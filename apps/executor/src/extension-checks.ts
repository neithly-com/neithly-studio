import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { LOCK_FILE, OLD_LOCK_FILE, readLock } from "@repo/extensions/apply";

import { type Account, CommandError, runCommand } from "#src/command";
import { tail } from "#src/jobs";

/** What a check of an extension says is wrong, with the file of the project it speaks of. */
export type ExtensionProblem = { file: string; path?: string; message: string };

/** The longest a check runs, and the most problems the tool keeps of all of them (ADR 0092). */
export const CHECK_TIMEOUT_MS = 30_000;
/** What Node gets for a check, unless the caller gives more (`nodeEnvironment`). */
export const CHECK_NODE_OPTIONS = "--max-old-space-size=512";
export const MAX_PROBLEMS = 200;

/**
 * Run by `node` in the folder of the project, as the account of the project: it imports the check
 * (a `.ts` file, which Node strips of its types), gives it a read-only view of the project and
 * prints what it answers as one marked line of JSON. The check is the project's own code: it runs
 * there, never in the tool (ADR 0092). The view is a convenience, not a sandbox: a check can import
 * `node:fs` itself, and a symlink inside the project is followed. What holds it is the account of
 * the project, the time limit and the bounds on its output, and with no isolation (a development
 * setup) it runs as the executor's own user, as the pnpm steps do.
 */
/** The line the runner writes its answer on: what a check prints itself cannot be mistaken for it. */
const ANSWER = "check-answer: ";

/** What the runner writes before the message of a check that failed, so that it is told from Node's own. */
const ERROR = "check-error: ";

const RUNNER = `
const ERROR = ${JSON.stringify(ERROR)};
const ANSWER = ${JSON.stringify(ANSWER)};
import { readFile, readdir } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { registerHooks } from "node:module";
// The extensions are TypeScript written as the NestJS code is, with no extension on an import
// (\`./check/check\`), which Node does not resolve: try the file as \`.ts\`, then its folder's \`index.ts\`.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context); } catch (error) {
      if (!["ERR_MODULE_NOT_FOUND", "ERR_UNSUPPORTED_DIR_IMPORT"].includes(error.code) || !/^(\\.{1,2}\\/|\\/|file:)/.test(specifier)) throw error;
      for (const suffix of [".ts", "/index.ts"]) {
        try { return nextResolve(specifier + suffix, context); } catch { /* not this suffix: the next one, then the first error */ }
      }
      throw error;
    }
  },
});
const [root, file] = process.argv.slice(1);
const inside = (path) => {
  const full = resolve(root, path);
  if (full !== root && !full.startsWith(root + sep)) throw new Error("Outside the project: " + path);
  return full;
};
const walk = async (folder) => {
  const found = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const path = join(folder, entry.name);
    if (entry.isDirectory()) found.push(...(await walk(path)));
    else if (entry.isFile()) found.push(relative(root, path).split(sep).join("/"));
  }
  return found;
};
const project = {
  async read(path) {
    try { return await readFile(inside(path), "utf8"); } catch (error) { if (error.code === "ENOENT") return undefined; throw error; }
  },
  async list(prefix) { return (await walk(root)).filter((path) => path.startsWith(prefix)).sort(); },
};
try {
  const check = (await import(pathToFileURL(inside(file)).href)).default;
  if (!check || check.kind !== "check" || typeof check.run !== "function") throw new Error("It does not export defineCheck(...) by default");
  const problems = await check.run(project);
  if (!Array.isArray(problems)) throw new Error("A check answers a list of problems");
  process.stdout.write("\\n" + ANSWER + JSON.stringify(problems) + "\\n");
} catch (error) {
  process.stderr.write(ERROR + (error instanceof Error ? error.message : String(error)).split("\\n")[0] + "\\n");
  process.exitCode = 1;
}
`;

/** The checks the lock of a folder names, as the paths of their files in the project. */
export async function checkFilesOf(work: string): Promise<string[]> {
  const text = await readFirst(work, [LOCK_FILE, OLD_LOCK_FILE]);
  if (text === undefined) return [];
  const lock = readLock(text);
  return Object.entries(lock.extensions).flatMap(([slug, locked]) =>
    (locked.checks ?? []).map((check) => `packages/${slug}/${check.file}`),
  );
}

async function readFirst(work: string, names: string[]) {
  for (const name of names) {
    try {
      return await readFile(join(work, name), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return undefined;
}

/**
 * Runs each check of the lock in a process of its own, with a time limit, and gathers the problems.
 * A check that throws, times out or answers what is not a list is one problem of the project (its
 * own file), never a failed list: the others still run. At most `MAX_PROBLEMS` are kept.
 */
export async function runExtensionChecks(
  work: string,
  options: {
    account?: Account;
    env?: Record<string, string>;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<{ problems: ExtensionProblem[]; truncated: boolean }> {
  const problems: ExtensionProblem[] = [];
  for (const file of await checkFilesOf(work)) {
    if (problems.length > MAX_PROBLEMS) break;
    try {
      const { stdout } = await runCommand(
        "node",
        ["--input-type=module", "-e", RUNNER, work, file],
        {
          cwd: work,
          timeoutMs: options.timeoutMs ?? CHECK_TIMEOUT_MS,
          maxOutput: 4 * 1024 * 1024,
          ...(options.account ? { account: options.account } : {}),
          ...(options.signal ? { signal: options.signal } : {}),
          env: { NODE_OPTIONS: CHECK_NODE_OPTIONS, ...options.env },
        },
      );
      problems.push(...parse(stdout.toString(), file));
    } catch (error) {
      problems.push({ file, message: failure(error) });
    }
  }
  return { problems: problems.slice(0, MAX_PROBLEMS), truncated: problems.length > MAX_PROBLEMS };
}

function failure(error: unknown) {
  if (error instanceof CommandError) {
    if (error.reason === "timeout")
      return `This check took longer than ${error.limitMs ?? CHECK_TIMEOUT_MS} ms and was stopped`;
    if (error.reason === "output") return "This check wrote too much and was stopped";
    if (error.reason === "aborted") throw error;
    const said = tail(error.stderr)
      .split("\n")
      .find((line) => line.startsWith(ERROR));
    return `This check failed: ${said ? said.slice(ERROR.length) : "it stopped with no message"}`;
  }
  return `This check could not run: ${error instanceof Error ? error.message : String(error)}`;
}

function parse(text: string, file: string): ExtensionProblem[] {
  try {
    // The last marked line: whatever the check printed before it is its own business.
    const answer = text.split("\n").findLast((line) => line.startsWith(ANSWER));
    if (answer === undefined) throw new Error("no answer");
    const list: unknown = JSON.parse(answer.slice(ANSWER.length));
    if (!Array.isArray(list)) throw new Error("not a list");
    return list.flatMap((item): ExtensionProblem[] => {
      const { file: at, path, message } = (item ?? {}) as Record<string, unknown>;
      if (typeof at !== "string" || typeof message !== "string") {
        return [{ file, message: "This check answered a problem with no file or no message" }];
      }
      return [{ file: at, ...(typeof path === "string" ? { path } : {}), message }];
    });
  } catch {
    return [{ file, message: "This check answered something that is not a list of problems" }];
  }
}
