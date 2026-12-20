import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Local (ADR 0020, 0054): the clone of a project on this machine, started by the application
 * instead of by a terminal. It runs what the user guide says to type, `pnpm install`,
 * `pnpm bootstrap`, then `pnpm dev`, and gives the console the admin key `pnpm bootstrap` wrote, so
 * that nothing is pasted.
 */

export type LocalState = "stopped" | "preparing" | "running" | "failed";

/** Why a start failed, for the console to say it in its own words. */
export type LocalProblem = "folder" | "docker" | "key" | "exit";

export interface LocalStatus {
  state: LocalState;
  folder: string | null;
  /** The admin key of the project, once it is known. */
  key: string | null;
  /** The last lines the commands wrote, the oldest first. */
  log: string[];
  problem: LocalProblem | null;
}

export interface Running {
  /** The exit code; null when a signal ended it. */
  exited: Promise<number | null>;
  /** Ends the command and what it started. */
  kill(): Promise<void>;
}

/** What runs a command: given to the manager, so that a test needs no `pnpm`. */
export type Runner = (
  command: string,
  args: string[],
  cwd: string,
  onLine: (line: string) => void,
) => Running;

const LOG_LINES = 200;

/** The value of `ADMIN_API_KEY` in the text of a `.env` file, if it has one. */
export function readAdminKey(env: string): string | undefined {
  const line = env.split(/\r?\n/).find((text) => /^\s*ADMIN_API_KEY\s*=/.test(text));
  const value = line
    ?.slice(line.indexOf("=") + 1)
    .trim()
    .replace(/^(["'])(.*)\1$/, "$2");
  return value ? value : undefined;
}

/** The commands to run before `pnpm dev`, from what the folder holds. */
export function setupSteps(folder: string): string[][] {
  const key = adminKeyOf(folder);
  if (!existsSync(join(folder, "node_modules")) || key === undefined) {
    return [["install"], ["bootstrap"]];
  }
  // The other days: the database and the queue, if the project has them in Docker.
  try {
    const scripts = (
      JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as {
        scripts?: Record<string, string>;
      }
    ).scripts;
    return scripts?.["infra:up"] ? [["infra:up"]] : [];
  } catch {
    return [];
  }
}

export function adminKeyOf(folder: string): string | undefined {
  try {
    return readAdminKey(readFileSync(join(folder, "apps", "api", ".env"), "utf8"));
  } catch {
    return undefined;
  }
}

const empty = (): LocalStatus => ({
  state: "stopped",
  folder: null,
  key: null,
  log: [],
  problem: null,
});

/** The projects' Local that this application started, one process each. */
export class LocalProjects {
  readonly #statuses = new Map<string, LocalStatus>();
  readonly #running = new Map<string, Running>();
  /** Told to stop while preparing: the next command is not started. */
  readonly #cancelled = new Set<string>();

  constructor(
    private readonly runner: Runner,
    private readonly changed: (id: string, status: LocalStatus) => void,
  ) {}

  status(id: string): LocalStatus {
    return this.#statuses.get(id) ?? empty();
  }

  #set(id: string, patch: Partial<LocalStatus>) {
    const status = { ...this.status(id), ...patch };
    this.#statuses.set(id, status);
    this.changed(id, status);
  }

  #line(id: string, line: string) {
    const log = [...this.status(id).log, line].slice(-LOG_LINES);
    this.#set(id, { log });
  }

  async start(id: string, folder: string): Promise<void> {
    const state = this.status(id).state;
    if (state === "preparing" || state === "running") return;
    this.#cancelled.delete(id);
    if (!existsSync(join(folder, "package.json"))) {
      return this.#set(id, { ...empty(), state: "failed", folder, problem: "folder" });
    }
    this.#set(id, { ...empty(), state: "preparing", folder });

    for (const args of setupSteps(folder)) {
      if (this.#cancelled.has(id)) return this.#set(id, { state: "stopped" });
      this.#line(id, `$ pnpm ${args.join(" ")}`);
      const step = this.runner("pnpm", args, folder, (line) => this.#line(id, line));
      this.#running.set(id, step);
      const code = await step.exited;
      this.#running.delete(id);
      if (this.#cancelled.has(id)) return this.#set(id, { state: "stopped" });
      if (code !== 0) {
        const docker = this.status(id).log.some((line) => /docker/i.test(line));
        return this.#set(id, { state: "failed", problem: docker ? "docker" : "exit" });
      }
    }

    const key = adminKeyOf(folder);
    if (key === undefined) return this.#set(id, { state: "failed", problem: "key" });
    this.#line(id, "$ pnpm dev");
    const dev = this.runner("pnpm", ["dev"], folder, (line) => this.#line(id, line));
    this.#running.set(id, dev);
    this.#set(id, { state: "running", key });
    void dev.exited.then((code) => {
      // Ended by `stop` or by the project: only the second is a failure.
      if (this.#running.get(id) !== dev) return;
      this.#running.delete(id);
      this.#set(id, code === 0 ? { state: "stopped" } : { state: "failed", problem: "exit" });
    });
  }

  async stop(id: string): Promise<void> {
    this.#cancelled.add(id);
    const running = this.#running.get(id);
    this.#running.delete(id);
    await running?.kill();
    if (this.status(id).state !== "failed") this.#set(id, { state: "stopped" });
  }

  /** At quit: nothing this application started stays behind. */
  async stopAll(): Promise<void> {
    await Promise.all([...this.#statuses.keys()].map((id) => this.stop(id)));
  }
}

/** Runs a command through the shell, as one would type it: `pnpm` is a script on Windows. */
export const run: Runner = (command, args, cwd, onLine) => {
  const windows = process.platform === "win32";
  // Its own process group on Unix, so that `pnpm dev` and everything it started end together.
  const child = spawn(command, args, {
    cwd,
    shell: windows,
    detached: !windows,
    windowsHide: true,
  });
  const lines = (chunk: Buffer) => {
    for (const line of chunk.toString().split(/\r?\n/)) if (line.trim()) onLine(line);
  };
  child.stdout.on("data", lines);
  child.stderr.on("data", lines);
  const exited = new Promise<number | null>((resolve) => {
    child.on("close", (code) => resolve(code));
    child.on("error", (error) => {
      onLine(error.message);
      resolve(127);
    });
  });
  return {
    exited,
    async kill() {
      if (child.exitCode !== null || child.pid === undefined) return;
      if (windows) {
        spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
      } else {
        const signal = (name: NodeJS.Signals) => {
          try {
            process.kill(-child.pid!, name);
          } catch {
            // Already gone.
          }
        };
        signal("SIGTERM");
        // A project that ignores the request is ended after 8 s, as the supervisor does.
        const timer = setTimeout(() => signal("SIGKILL"), 8000);
        await exited;
        clearTimeout(timer);
        return;
      }
      await exited;
    },
  };
};
