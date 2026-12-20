"""What the app measures of itself, in memory, for the admin API (`metrics`): its process each
minute, and its HTTP requests by route, as the APIs of the tool do. Nothing is kept past a restart;
several instances each answer for themselves. Python has no event loop delay nor heap to report as
Node does: those measures are left out, and the console shows what is there."""

import math
import os
import resource
import sys
import threading
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime

# The bounds of the durations, in milliseconds: those OpenTelemetry advises for
# `http.server.request.duration` (0.005 s to 10 s). A request counts in the first bucket it fits,
# or past the last one.
DURATION_BOUNDS = [5, 10, 25, 50, 75, 100, 250, 500, 750, 1000, 2500, 5000, 7500, 10_000]

MINUTE = 60_000
HOUR = 3_600_000
# The windows of a read: the last hour by minute, the last 24 hours by hour.
WINDOWS = {"1h": ("1m", MINUTE, 60), "24h": ("1h", HOUR, 24)}
MB = 1024 * 1024


def measured(path: str) -> bool:
    """Paths that measure nothing: the health checks and the admin API, called all the time."""
    return not (path == "/health" or path.startswith("/admin/"))


def _empty_durations() -> list[int]:
    return [0] * (len(DURATION_BOUNDS) + 1)


@dataclass
class _Route:
    requests: int = 0
    client_errors: int = 0
    server_errors: int = 0
    durations: list[int] = field(default_factory=_empty_durations)


@dataclass
class _Sample:
    rss: float
    cpu: float


@dataclass
class _Bucket:
    start: int
    routes: dict[tuple[str, str], _Route] = field(default_factory=dict)
    # Requests that matched no route: a robot that tries addresses adds no line.
    unmatched: int = 0
    samples: list[_Sample] = field(default_factory=list)


class _Buckets:
    """The buckets of one size, the current one last, those older than `count` dropped."""

    def __init__(self, size: int, count: int):
        self.size = size
        self.count = count
        self.buckets: list[_Bucket] = []

    def at(self, now: int) -> _Bucket:
        start = now // self.size * self.size
        if not self.buckets or self.buckets[-1].start != start:
            self.buckets.append(_Bucket(start))
            oldest = start - (self.count - 1) * self.size
            self.buckets = [bucket for bucket in self.buckets if bucket.start >= oldest]
        return self.buckets[-1]

    def window(self, now: int) -> list[_Bucket]:
        """The `count` buckets that end with the one of `now`, oldest first: empty where none."""
        current = now // self.size * self.size
        by_start = {bucket.start: bucket for bucket in self.buckets}
        starts = [current - (self.count - 1 - index) * self.size for index in range(self.count)]
        return [by_start.get(start) or _Bucket(start) for start in starts]


def percentile(durations: list[int], p: float) -> float | None:
    """A percentile of the durations counted by bucket, interpolated in its bucket; past the last
    bound, the last bound. None without a request."""
    total = sum(durations)
    if total == 0:
        return None
    rank = p * total
    seen = 0
    for index, count in enumerate(durations):
        if count > 0 and seen + count >= rank:
            if index >= len(DURATION_BOUNDS):
                return DURATION_BOUNDS[-1]
            lower = DURATION_BOUNDS[index - 1] if index > 0 else 0
            upper = DURATION_BOUNDS[index]
            return round(lower + (rank - seen) / count * (upper - lower), 1)
        seen += count
    return DURATION_BOUNDS[-1]


def _rss() -> float:
    """The memory the process holds now, in bytes: from /proc on Linux, else its peak."""
    try:
        with open("/proc/self/statm") as statm:
            return int(statm.read().split()[1]) * os.sysconf("SC_PAGE_SIZE")
    except (OSError, ValueError, IndexError):
        peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        # In kilobytes on Linux, in bytes on macOS.
        return peak if sys.platform == "darwin" else peak * 1024


def _iso(milliseconds: int) -> str:
    return datetime.fromtimestamp(milliseconds / 1000, UTC).isoformat().replace("+00:00", "Z")


class Metrics:
    def __init__(self, started_at: datetime, clock=lambda: int(time.time() * 1000)):
        self.started_at = started_at
        self.clock = clock
        self.minutes = _Buckets(MINUTE, WINDOWS["1h"][2])
        self.hours = _Buckets(HOUR, WINDOWS["24h"][2])
        self.guard = threading.Lock()
        self.cpu = time.process_time()
        self.cpu_at = time.monotonic()
        self.timer: threading.Timer | None = None

    def start(self) -> None:
        """Samples the process each minute, on a daemon thread that never keeps it alive."""

        def tick():
            self.sample()
            self.timer = threading.Timer(MINUTE / 1000, tick)
            self.timer.daemon = True
            self.timer.start()

        if self.timer is None:
            self.timer = threading.Timer(MINUTE / 1000, tick)
            self.timer.daemon = True
            self.timer.start()

    def stop(self) -> None:
        if self.timer is not None:
            self.timer.cancel()
            self.timer = None

    def record(self, method: str, route: str | None, status: int, duration: float) -> None:
        now = self.clock()
        with self.guard:
            for bucket in (self.minutes.at(now), self.hours.at(now)):
                if route is None:
                    bucket.unmatched += 1
                    continue
                counts = bucket.routes.setdefault((method, route), _Route())
                counts.requests += 1
                if status >= 500:
                    counts.server_errors += 1
                elif status >= 400:
                    counts.client_errors += 1
                index = next(
                    (i for i, bound in enumerate(DURATION_BOUNDS) if duration <= bound),
                    len(DURATION_BOUNDS),
                )
                counts.durations[index] += 1

    def _measure(self) -> _Sample:
        """What the process uses now, and its share of one core since the sample before."""
        elapsed = time.monotonic() - self.cpu_at
        used = time.process_time() - self.cpu
        return _Sample(rss=_rss(), cpu=used / elapsed if elapsed > 0 else 0)

    def sample(self) -> None:
        now = self.clock()
        sample = self._measure()
        with self.guard:
            self.cpu = time.process_time()
            self.cpu_at = time.monotonic()
            self.minutes.at(now).samples.append(sample)
            self.hours.at(now).samples.append(sample)

    def read(self, window: str) -> dict:
        """A window of the measures, by bucket, oldest first, the current one last."""
        now = self.clock()
        bucket_name, _, _ = WINDOWS[window]
        with self.guard:
            buckets = (self.minutes if window == "1h" else self.hours).window(now)
            keys = {key for bucket in buckets for key in bucket.routes}
            routes = []
            for method, route in keys:
                counts = [bucket.routes.get((method, route)) for bucket in buckets]
                every = _empty_durations()
                for item in counts:
                    if item is not None:
                        every = [a + b for a, b in zip(every, item.durations, strict=True)]
                routes.append(
                    {
                        "method": method,
                        "route": route,
                        "requests": [item.requests if item else 0 for item in counts],
                        "clientErrors": [item.client_errors if item else 0 for item in counts],
                        "serverErrors": [item.server_errors if item else 0 for item in counts],
                        "p95": [
                            percentile(item.durations, 0.95) if item else None for item in counts
                        ],
                        "durations": {
                            "p50": percentile(every, 0.5),
                            "p95": percentile(every, 0.95),
                            "p99": percentile(every, 0.99),
                        },
                    }
                )
            samples = [list(bucket.samples) for bucket in buckets]
            unmatched = [bucket.unmatched for bucket in buckets]
            starts = [bucket.start for bucket in buckets]
        routes.sort(key=lambda item: (-sum(item["requests"]), item["route"]))

        # An hour is its minutes: the mean of the processor, the highest of the memory.
        def of(pick, combine):
            values = [[pick(sample) for sample in group] for group in samples]
            return [round(combine(group), 3) if group else None for group in values]

        live = self._measure()
        started = math.floor(self.started_at.timestamp() * 1000)
        return {
            "now": _iso(now),
            "startedAt": _iso(started),
            "window": window,
            "bucket": bucket_name,
            "buckets": [_iso(start) for start in starts],
            # Whether the first bucket began before the process: it counts from the start only.
            "from": _iso(max(starts[0], started)),
            "durationBounds": DURATION_BOUNDS,
            "process": {
                "rss": of(lambda sample: sample.rss / MB, max),
                "cpu": of(lambda sample: sample.cpu, lambda group: sum(group) / len(group)),
                "current": {"rss": round(live.rss / MB, 1), "cpu": round(live.cpu, 3)},
            },
            "routes": routes,
            "unmatched": unmatched,
        }
