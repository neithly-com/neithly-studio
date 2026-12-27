import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

/** How long each thing may take: the lease of a run whose process died has to expire first. */
const PATIENCE_MS = 180_000;

/**
 * The port of the first application, the next ones follow. Under those the system gives to the
 * connections that go out (32768 and up on Linux): one of these would take it now and then.
 */
const FIRST_PORT = 23_100;

/** An application of the project as it is deployed: its bundle, in a process of its own. */
function start(project: string, folder: string, port: number, log: string) {
  const child = spawn(process.execPath, ["--env-file=.env", "dist/main.js"], {
    cwd: join(project, "apps", folder),
    env: { ...process.env, PORT: String(port), WITNESS_LOG: log },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (chunk: Buffer) => (output += chunk.toString()));
  }
  return { child, port, output: () => output };
}

/** The death of a process: no handler runs, nothing is recorded. */
async function kill(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const closed = once(child, "close");
  child.kill("SIGKILL");
  await closed;
}

/**
 * The workflows of an extension in the applications of `project`, built and killed for good (ADR
 * 0097): a run goes on after a death in a step then in a sleep, no finished step done again, and
 * a time starts one run though two applications have the workflow. What only a real process shows:
 * the tests of the project run in theirs.
 */
export async function checkRestarts(project: string, folders: readonly [string, string]) {
  const place = mkdtempSync(join(tmpdir(), "neithly-studio-witness-"));
  const log = join(place, "log");
  const lines = () =>
    existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : []; //
  const count = (start: string) => lines().filter((line) => line.startsWith(start)).length;
  const running: ReturnType<typeof start>[] = [];

  async function until(
    what: string,
    there: () => boolean | Promise<boolean>,
    /** The application it is expected of, the last one started unless said. */
    app = running.at(-1),
  ) {
    const deadline = performance.now() + PATIENCE_MS;
    while (!(await there())) {
      const code = app?.child.exitCode ?? null;
      if (code !== null || performance.now() > deadline) {
        throw new Error(
          `The workflows of an extension: no ${what}${code === null ? "" : `, exit code ${code}`}.\n${lines().join("\n")}\n${app?.output().slice(-4000)}`,
        );
      }
      await delay(100);
    }
  }
  async function launch(folder: string, port: number) {
    const app = start(project, folder, port, log);
    running.push(app);
    const answers = () =>
      fetch(`http://127.0.0.1:${port}/health`).then(
        ({ ok }) => ok,
        () => false,
      );
    await until(`answer of ${folder}`, answers, app);
    return app;
  }

  try {
    const [first, second] = folders;
    const killed = await launch(first, FIRST_PORT);
    await fetch(`http://127.0.0.1:${killed.port}/sell`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ seat: "A1", price: 1 }),
    });
    await until("step started", () => count("printing ") === 1);
    await kill(killed.child);

    writeFileSync(`${log}.go`, "");
    const again = await launch(first, FIRST_PORT + 1);
    await until("step done after a death", () => count("printed") === 1);
    // Its five seconds have just begun.
    await kill(again.child);

    await Promise.all([launch(first, FIRST_PORT + 2), launch(second, FIRST_PORT + 3)]);
    await until("end of the run after a death in its sleep", () => count("told") === 1);

    // Two whole minutes, which both applications were there to start.
    const before = new Set(lines().filter((line) => line.startsWith("counted ")));
    before.add(`counted ${new Date().toISOString().slice(0, 16)}`);
    const counted = () =>
      lines().filter((line) => line.startsWith("counted ") && !before.has(line));
    await until("start at a time", () => new Set(counted()).size === 2);
    await delay(5000);
    if (counted().length !== new Set(counted()).size) {
      throw new Error(`One time started several runs:\n${counted().join("\n")}`);
    }

    const keys = new Set(lines().filter((line) => line.startsWith("printing ")));
    if (count("reserved ") !== 1 || count("printing ") !== 2 || keys.size !== 1) {
      throw new Error(`The run did not go on where it was:\n${lines().join("\n")}`);
    }
  } finally {
    await Promise.all(running.map(({ child }) => kill(child)));
    rmSync(place, { recursive: true, force: true });
  }
}
