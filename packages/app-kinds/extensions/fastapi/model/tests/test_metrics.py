from datetime import UTC, datetime

from fastapi.testclient import TestClient

from app.main import app
from app.metrics import DURATION_BOUNDS, Metrics, percentile
from app.settings import settings

KEY = "k" * 32
START = datetime(2026, 11, 10, 12, 10, tzinfo=UTC)


def at(minutes: float) -> int:
    return int(START.timestamp() * 1000 + minutes * 60_000)


def test_counts_requests_by_route_and_bucket_with_their_errors():
    now = [at(5)]
    metrics = Metrics(START, clock=lambda: now[0])
    metrics.record("GET", "/orders/{id}", 200, 12)
    metrics.record("GET", "/orders/{id}", 404, 3)
    now[0] = at(6)
    metrics.record("GET", "/orders/{id}", 500, 90)
    metrics.record("GET", None, 404, 1)

    read = metrics.read("1h")
    (route,) = read["routes"]
    assert route["method"] == "GET" and route["route"] == "/orders/{id}"
    assert route["requests"][-2:] == [2, 1]
    assert route["clientErrors"][-2:] == [1, 0]
    assert route["serverErrors"][-2:] == [0, 1]
    assert read["unmatched"][-1] == 1
    assert len(read["buckets"]) == 60 and read["bucket"] == "1m"
    # It started 6 minutes ago: the measures count from its start.
    assert read["from"] == "2026-11-10T12:10:00Z"
    assert read["durationBounds"] == DURATION_BOUNDS


def test_samples_its_process_and_says_neither_heap_nor_event_loop():
    metrics = Metrics(START, clock=lambda: at(1))
    metrics.sample()
    process = metrics.read("24h")["process"]
    assert process["rss"][-1] > 0
    assert process["cpu"][-1] >= 0
    assert set(process) == {"rss", "cpu", "current"}
    assert set(process["current"]) == {"rss", "cpu"}


def test_percentiles_are_interpolated_in_their_bucket():
    durations = [0] * (len(DURATION_BOUNDS) + 1)
    assert percentile(durations, 0.5) is None
    durations[1] = 10  # between 5 and 10 ms
    assert percentile(durations, 0.5) == 7.5
    durations[-1] = 90  # past the last bound
    assert percentile(durations, 0.99) == DURATION_BOUNDS[-1]


def test_serves_its_measures_by_route_as_declared_leaving_out_health_and_admin():
    settings.admin_api_key = KEY
    client = TestClient(app)
    client.get("/hello")
    client.get("/health")
    client.get("/nowhere")
    read = client.get("/admin/v1/metrics", headers={"Authorization": f"Bearer {KEY}"}).json()
    routes = {(route["method"], route["route"]) for route in read["routes"]}
    assert ("GET", "/hello") in routes
    assert not any(route.startswith(("/health", "/admin")) for _, route in routes)
    assert sum(read["unmatched"]) >= 1
    assert read["instance"]["id"]
    day = client.get(
        "/admin/v1/metrics?window=24h", headers={"Authorization": f"Bearer {KEY}"}
    ).json()
    assert day["bucket"] == "1h" and len(day["buckets"]) == 24
