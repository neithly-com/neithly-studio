import { type ChildProcess, spawn } from "node:child_process";
import { readdir, readFile, readlink } from "node:fs/promises";
import { sep } from "node:path";

import type { Account } from "#src/command";

/**
 * Kills every process of a system user: what an executor stopped without warning (killed, out
 * of memory) left running of a project's Dev, which would hold its ports. Linux only, where
 * each project has its user; it reads /proc.
 */
export async function killProcessesOf(uid: number) {
  if (process.platform !== "linux" || uid === 0) return 0;
  let killed = 0;
  for (const entry of await readdir("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const status = await readFile(`/proc/${entry}/status`, "utf8");
      // Uid: real, effective, saved, filesystem.
      const real = /^Uid:\s+(\d+)/m.exec(status)?.[1];
      if (Number(real) !== uid) continue;
      process.kill(Number(entry), "SIGKILL");
      killed += 1;
    } catch {
      // Gone in between.
    }
  }
  return killed;
}

/** The uid and the parent of a process; nothing once it is gone. */
async function identityOf(pid: number) {
  try {
    const status = await readFile(`/proc/${pid}/status`, "utf8");
    return {
      uid: Number(/^Uid:\s+(\d+)/m.exec(status)?.[1]),
      parent: Number(/^PPid:\s+(\d+)/m.exec(status)?.[1]),
    };
  } catch {
    return undefined;
  }
}

/** The processes of `uid` that do not descend from `keeper`. */
export function orphansOf(
  processes: ReadonlyMap<number, { uid: number; parent: number }>,
  uid: number,
  keeper: number,
) {
  const kept = (pid: number) => {
    for (let at = processes.get(pid); at; at = processes.get(at.parent)) {
      if (at.parent === keeper) return true;
    }
    return false;
  };
  return [...processes].flatMap(([pid, identity]) =>
    identity.uid === uid && !kept(pid) ? [pid] : [],
  );
}

/**
 * As `killProcessesOf`, keeping what descends from `keeper`, this process: what is left is what
 * outlived the command that started it, adopted by another process since.
 */
export async function killOrphansOf(uid: number, keeper = process.pid) {
  if (process.platform !== "linux" || uid === 0) return 0;
  const processes = new Map<number, { uid: number; parent: number }>();
  for (const entry of await readdir("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    const identity = await identityOf(Number(entry));
    if (identity) processes.set(Number(entry), identity);
  }
  let killed = 0;
  for (const pid of orphansOf(processes, uid, keeper)) {
    try {
      process.kill(pid, "SIGKILL");
      killed += 1;
    } catch {
      // Gone in between.
    }
  }
  return killed;
}

/**
 * Kills every process that runs inside `dir` (its working directory is there, or below), but this
 * one: what an executor killed without warning left of a project's Dev when the projects share
 * one system user (no isolation: a machine of a developer, or a cloud session), where the user
 * cannot tell them. The orphan would hold the port of the application and the new one would start
 * again for ever on EADDRINUSE (scenario 17, R1). Linux only, where /proc says it.
 */
export async function killProcessesIn(dir: string, keeper = process.pid) {
  if (process.platform !== "linux") return 0;
  const inside = dir.endsWith(sep) ? dir : dir + sep;
  let killed = 0;
  for (const entry of await readdir("/proc")) {
    if (!/^\d+$/.test(entry) || Number(entry) === keeper) continue;
    try {
      const cwd = await readlink(`/proc/${entry}/cwd`);
      if (cwd !== dir && !cwd.startsWith(inside)) continue;
      process.kill(Number(entry), "SIGKILL");
      killed += 1;
    } catch {
      // Gone in between, or not ours to read.
    }
  }
  return killed;
}

/**
 * The memory a process takes, in bytes, what was moved to the swap included: as much is taken from
 * the server. Nothing once it is gone, nor elsewhere than on Linux, where /proc says it.
 */
export async function memoryOf(pid: number) {
  if (process.platform !== "linux") return undefined;
  try {
    const status = await readFile(`/proc/${pid}/status`, "utf8");
    const kilobytes = ["VmRSS", "VmSwap"].map((name) =>
      Number(new RegExp(`^${name}:\\s+(\\d+) kB`, "m").exec(status)?.[1] ?? 0),
    );
    return (kilobytes[0]! + kilobytes[1]!) * 1024;
  } catch {
    return undefined;
  }
}

/**
 * The most memory an application of Dev may take, all of it: its JavaScript objects stop at half
 * of that, but not its buffers (test of 2026-12-15, L9; the figure is the owner's, 2026-12-16).
 */
export const DEV_MEMORY = 1024 ** 3;

/** The end of what an application of Dev wrote: enough to see why it stopped. */
export const DEV_OUTPUT = 32 * 1024;

export type DevProcessSpec = {
  command: string;
  args: string[];
  cwd: string;
  /** All of its environment: nothing of the executor's. */
  env: Record<string, string>;
  account?: Account;
  /** The most memory it may take, in bytes: over it, it is stopped and starts again. */
  maxMemory?: number;
  /**
   * Where it answers /health. Given, an application that holds the connection and says nothing
   * for `Watchdog.failures` probes in a row is killed, then started again like any that stops.
   */
  healthUrl?: string;
  /**
   * Told of each stop it did not ask for: how it stopped, and how long it waits, in milliseconds,
   * before it starts again. Not of what it wrote, which is the project's.
   */
  onStop?: (how: string, delay: number) => void;
};

/** How long an application that stopped waits before it starts again, in milliseconds. */
export type RestartTiming = {
  first: number;
  max: number;
  stable: number;
  /** How often its memory is read. */
  watch: number;
};

export const RESTART: RestartTiming = {
  first: 1_000,
  max: 30_000,
  stable: 60_000,
  watch: 1_000,
};

/**
 * How an application that froze is told from one that is slow: a probe every `every`
 * milliseconds, each given `timeout`; `failures` timeouts in a row make it frozen.
 */
export type Watchdog = { every: number; timeout: number; failures: number };

/**
 * About 20 s of silence. A synchronous loop freezes the whole Node process and nothing inside it
 * can end that, so the executor does, from outside. Only a probe that times out counts: a
 * refused connection is an application that does not listen yet (it migrates first) or that
 * stopped, which its restart already handles, and any answer, even an error one, is a live one.
 * A legitimate synchronous job of more than 20 s is killed too: it blocks every request the same
 * way, and the reason written in the logs says how long the application was silent.
 */
export const WATCHDOG: Watchdog = { every: 5_000, timeout: 5_000, failures: 4 };

export type DevProcessState = {
  status: "running" | "restarting" | "stopped";
  /** How many times it started again after a stop it did not ask for. */
  restarts: number;
  startedAt: string | null;
  /** Its last stop was for the memory it took, over the most it may. */
  stoppedFor?: "memory";
  /** The end of what it wrote, its last start included. */
  output: string;
};

/**
 * An application of Dev: started as the project's user, started again when it stops, with a
 * longer wait each time it stops in a row, until `stop`.
 */
export class DevProcess {
  private readonly spec: DevProcessSpec;
  private readonly timing: RestartTiming;
  private readonly memory: typeof memoryOf;
  private readonly watchdog: Watchdog;
  private child: ChildProcess | undefined;
  private exited: Promise<void> = Promise.resolve();
  private timer: NodeJS.Timeout | undefined;
  private delay = 0;
  private stopping = false;
  private state: DevProcessState = {
    status: "stopped",
    restarts: 0,
    startedAt: null,
    output: "",
  };

  constructor(
    spec: DevProcessSpec,
    timing: RestartTiming = RESTART,
    memory = memoryOf,
    watchdog: Watchdog = WATCHDOG,
  ) {
    this.spec = spec;
    this.timing = timing;
    this.memory = memory;
    this.watchdog = watchdog;
  }

  get current(): DevProcessState {
    return { ...this.state };
  }

  private write(text: string) {
    const output = this.state.output + text;
    this.state.output = output.length <= DEV_OUTPUT ? output : output.slice(-DEV_OUTPUT);
  }

  /**
   * Kills a process that takes more memory than it may; `over` is told first. Killed at once: one
   * that fills the memory has no time to stop in good order, and a step that does it counts as cut,
   * so that the engine fails it rather than start it again for ever (L8).
   */
  private watch(child: ChildProcess, max: number, over: () => void) {
    let reading = false;
    const timer = setInterval(() => {
      if (reading || child.pid === undefined) return;
      reading = true;
      void this.memory(child.pid).then((taken) => {
        reading = false;
        if (taken === undefined || taken <= max || this.child !== child || this.stopping) return;
        clearInterval(timer);
        over();
        child.kill("SIGKILL");
      });
    }, this.timing.watch);
    timer.unref();
    return timer;
  }

  /**
   * Kills a process that stops answering /health, told by `frozen` first, one probe at a time.
   * SIGKILL: a frozen Node process never runs its SIGTERM handler.
   */
  private probe(child: ChildProcess, url: string, frozen: (silence: number) => void) {
    const { every, timeout, failures } = this.watchdog;
    let silent = 0;
    let timer: NodeJS.Timeout | undefined;
    const run = async () => {
      try {
        await fetch(url, { signal: AbortSignal.timeout(timeout) });
        silent = 0;
      } catch (error) {
        // Only the timeout: see WATCHDOG.
        silent = (error as Error).name === "TimeoutError" ? silent + 1 : 0;
      }
      if (this.child !== child || this.stopping) return;
      if (silent >= failures) {
        frozen(Math.round((silent * (every + timeout)) / 1000));
        child.kill("SIGKILL");
        return;
      }
      timer = setTimeout(() => void run(), every);
      timer.unref();
    };
    timer = setTimeout(() => void run(), every);
    timer.unref();
    return () => clearTimeout(timer);
  }

  start() {
    if (this.stopping || this.child) return;
    const { command, args, cwd, env, account, maxMemory, healthUrl } = this.spec;
    const startedAt = Date.now();
    this.state.startedAt = new Date(startedAt).toISOString();
    this.state.status = "running";
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      ...(account ? { uid: account.uid, gid: account.gid } : {}),
    });
    this.child = child;
    child.stdout?.setEncoding("utf8").on("data", (chunk: string) => this.write(chunk));
    child.stderr?.setEncoding("utf8").on("data", (chunk: string) => this.write(chunk));
    let filled = false;
    const watching =
      maxMemory === undefined
        ? undefined
        : this.watch(child, maxMemory, () => {
            filled = true;
          });
    let frozenFor: number | undefined;
    const unwatch = healthUrl
      ? this.probe(child, healthUrl, (seconds) => {
          frozenFor = seconds;
        })
      : undefined;
    this.exited = new Promise((resolve) => {
      let ended = false;
      const end = (how: string) => {
        if (ended) return;
        ended = true;
        clearInterval(watching);
        unwatch?.();
        this.child = undefined;
        resolve();
        if (this.stopping) {
          this.state.status = "stopped";
          return;
        }
        const ran = Date.now() - startedAt;
        this.delay =
          ran >= this.timing.stable
            ? this.timing.first
            : Math.min(Math.max(this.delay * 2, this.timing.first), this.timing.max);
        this.state.status = "restarting";
        this.state.restarts += 1;
        if (filled) this.state.stoppedFor = "memory";
        else delete this.state.stoppedFor;
        this.write(`\n[Stopped: ${how}. Starting again in ${this.delay / 1000} s]\n`);
        this.timer = setTimeout(() => this.start(), this.delay);
        this.spec.onStop?.(how, this.delay);
      };
      child.once("error", (error) => end(error.message));
      child.once("exit", (code, signal) => {
        if (frozenFor !== undefined)
          end(`it did not answer /health for ${frozenFor} s, so it was killed`);
        else if (filled)
          end(`it took more than ${Math.round(maxMemory! / 1024 ** 2)} MB of memory`);
        else end(signal ? `signal ${signal}` : `exit code ${code}`);
      });
    });
  }

  /** Stops it for good: SIGTERM, then SIGKILL after `timeoutMs`. */
  async stop(timeoutMs = 10_000) {
    this.stopping = true;
    clearTimeout(this.timer);
    const child = this.child;
    if (!child) {
      this.state.status = "stopped";
      return;
    }
    child.kill("SIGTERM");
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<"late">((resolve) => {
      timer = setTimeout(() => resolve("late"), timeoutMs);
    });
    if ((await Promise.race([this.exited, late])) === "late") {
      child.kill("SIGKILL");
      await this.exited;
    }
    clearTimeout(timer);
  }
}
