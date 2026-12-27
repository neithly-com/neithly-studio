import { fork, type Serializable } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

/** What a process apart sends back: what it made, or why it could not. */
export type ApartAnswer<Output> = { found: Output } | { failed: string };

/**
 * Where a process apart is. Bundled, the executor is dist/main.js and each process an entry next
 * to it, `dist/<name>.js` (rspack.config.ts). From the sources, as in the tests, `folder` is the
 * source folder and the process its .ts file, which Node runs with its types stripped: by default
 * from Node 23.6, as in the image, behind a flag before. `bundled` is false from the sources: a
 * process that imports a package of the monorepo can only run bundled, its imports having no
 * extension.
 */
export function apartPath(name: string, folder = import.meta.dirname) {
  const bundled = join(folder, `${name}.js`);
  return existsSync(bundled)
    ? { path: bundled, bundled: true }
    : { path: join(folder, `${name}.ts`), bundled: false };
}

/**
 * Work done in a process apart, which has `timeoutMs` from its start to answer: undefined when it
 * did not, the process killed. One process per task: two projects work at once, and one that runs
 * out stops only its own. The process reads one message, answers once and leaves.
 */
export function runApart<Output>(worker: string, input: Serializable, timeoutMs: number) {
  return new Promise<Output | undefined>((resolve, reject) => {
    const child = fork(worker, [], {
      // Never the executor's own flags (--inspect would take its port), and only what Node needs
      // to run the .ts of the sources.
      execArgv: worker.endsWith(".ts")
        ? ["--experimental-strip-types", "--disable-warning=ExperimentalWarning"]
        : [],
      // Nothing of the executor's environment, which holds its secret: no task needs any of it.
      env: {},
      stdio: ["ignore", "ignore", "inherit", "ipc"],
      // Structured clone, not JSON: the files of a project go over, and so does an index.
      serialization: "advanced",
    });
    let done = false;
    const finish = (then: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child.kill("SIGKILL");
      then();
    };
    const timer = setTimeout(() => finish(() => resolve(undefined)), timeoutMs);
    child.once("message", (answer: ApartAnswer<Output>) =>
      finish(() => ("found" in answer ? resolve(answer.found) : reject(new Error(answer.failed)))),
    );
    child.once("error", (error) => finish(() => reject(error)));
    child.once("exit", (code, signal) =>
      finish(() => reject(new Error(`The task ended without an answer (${signal ?? code})`))),
    );
    child.send(input);
  });
}
