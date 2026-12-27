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

/** What the workflows of the witness extension said, and the applications that ran them. */
function bench(project: string) {
  const place = mkdtempSync(join(tmpdir(), "neithly-studio-witness-"));
  const log = join(place, "log");
  const lines = () =>
    existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : [];
  const count = (begin: string) => lines().filter((line) => line.startsWith(begin)).length;
  const running: ReturnType<typeof start>[] = [];

  async function until(
    what: string,
    there: () => boolean | Promise<boolean>,
    /** The application it is expected of, the last one started unless said. */
    app = running.at(-1),
  ) {
    const deadline = performance.now() + PATIENCE_MS;
    while (!(await there())) {
      const code = app?.child.exitCode ?? app?.child.signalCode ?? null;
      if (code !== null || performance.now() > deadline) {
        throw new Error(
          `The workflows of an extension: no ${what}${code === null ? "" : `, ended by ${code}`}.\n${lines().join("\n")}\n${app?.output().slice(-4000)}`,
        );
      }
      await delay(100);
    }
  }
  return {
    lines,
    count,
    until,
    /** Lets the step that prints go on, in this run and the next ones. */
    letGo: () => writeFileSync(`${log}.go`, ""),
    launch: async (folder: string, port: number) => {
      const app = start(project, folder, port, log);
      running.push(app);
      const answers = () =>
        fetch(`http://127.0.0.1:${port}/health`).then(
          ({ ok }) => ok,
          () => false,
        );
      await until(`answer of ${folder}`, answers, app);
      return app;
    },
    sell: ({ port }: { port: number }, seat: string) =>
      fetch(`http://127.0.0.1:${port}/sell`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ seat, price: 1 }),
      }),
    stop: async () => {
      await Promise.all(running.map(({ child }) => kill(child)));
      rmSync(place, { recursive: true, force: true });
    },
  };
}

/**
 * The workflows of an extension in the applications of `project`, built and killed for good (ADR
 * 0097): a run goes on after a death in a step then in a sleep, no finished step done again, and
 * a time starts one run though two applications have the workflow. What only a real process shows:
 * the tests of the project run in theirs.
 */
export async function checkRestarts(project: string, folders: readonly [string, string]) {
  const { lines, count, until, letGo, launch, sell, stop } = bench(project);
  try {
    const [first, second] = folders;
    const killed = await launch(first, FIRST_PORT);
    await sell(killed, "A1");
    await until("step started", () => count("printing ") === 1);
    await kill(killed.child);

    letGo();
    const again = await launch(first, FIRST_PORT + 1);
    // "waiting" comes after the step is recorded: a death right after "printed" could precede it.
    await until("step done after a death", () => count("waiting") === 1);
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
    await stop();
  }
}

/** What the tool does to the witness extension of a project, each time with the applications built again. */
export interface WitnessChanges {
  /** A release whose steps are not the same. */
  update(): void;
  /** Taken out of the project, then added again. */
  addAgain(): void;
}

/**
 * An update of an extension while one of its workflows waits (ADR 0097): that run ends with the code it
 * started with, and the next one takes the new code. So does the first one after the extension was
 * taken out and added again, though the engine never starts a version lower than it had.
 */
export async function checkUpdate(project: string, folder: string, changes: WitnessChanges) {
  const { lines, count, until, letGo, launch, sell, stop } = bench(project);
  const exactly = (line: string) => lines().filter((each) => each === line).length;
  try {
    letGo();
    const before = await launch(folder, FIRST_PORT + 4);
    await sell(before, "B2");
    await until("run that waits", () => count("waiting") === 1);
    await kill(before.child);

    changes.update();
    const updated = await launch(folder, FIRST_PORT + 5);
    await until("end of the run under way at the update", () => count("told") === 1);
    if (exactly("told") !== 1) {
      throw new Error(`A run went on with another code:\n${lines().join("\n")}`);
    }
    await sell(updated, "C3");
    await until("run of the new code", () => exactly("told otherwise") === 1);
    await kill(updated.child);

    changes.addAgain();
    const again = await launch(folder, FIRST_PORT + 6);
    await sell(again, "D4");
    await until("run of an extension added again", () => exactly("told otherwise") === 2);
    if (count("reserved ") !== 3 || exactly("told") !== 1) {
      throw new Error(`A run did what another had done:\n${lines().join("\n")}`);
    }
  } finally {
    await stop();
  }
}
