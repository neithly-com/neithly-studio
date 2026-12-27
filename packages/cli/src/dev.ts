import { spawn } from "node:child_process";
import { existsSync, watch } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { RuntimeFile } from "@repo/extensions/project-runtime";

import { type Database, type DatabaseInput, startDatabase } from "#src/dev-database";
import { APP, createProject, installInto } from "#src/dev-install";
import { load, required } from "#src/dev-load";
import { lackingPiece, piecesIn, piecesOf, queueOf } from "#src/dev-pieces";
import { type Command, messageOf } from "#src/dev-process";
import { ExtensionError } from "#src/extension";
import { cacheFolder } from "#src/postgres-binaries";

/**
 * `neithly-studio extension dev` (ADR 0105): a test project made beside the extension, the extension
 * installed in it as the tool installs it, and installed again at each save. The project is the
 * tool's own starter (an API alone), so what the extension does there is what it does in a real one.
 */

/** Where the test project lives: hidden, so that `build`, `check` and the preview never read it. */
export const DEV_FOLDER = ".neithly-studio";
const PROJECT = "dev-project";

/** What the command carries to make a project: the base of the generator and the runtime. */
export interface DevAssets {
  /** The folder of the base of the generator: a temporary copy when the command is bundled. */
  base: () => Promise<{ path: string; cleanup: () => Promise<void> }>;
  sdkFiles: () => RuntimeFile[];
}

export interface DevInput {
  /** Where the binaries of Postgres are kept (an extension with tables runs on one): the machine's cache. */
  cache?: string;
  /** Starts the database of the test project; `startDatabase` unless a test gives its own. */
  database?: (input: DatabaseInput) => Promise<Database>;
  folder: string;
  /** The folders of other extensions that this one requires, as `--with` gives them. */
  with: readonly string[];
  /** The values of the settings the plan is for, `name=value`: the defaults of the rest. */
  settings: readonly string[];
  port: number;
  assets: DevAssets;
  command: Command;
  out: (text: string) => void;
  err: (text: string) => void;
}

/** What a change of the package files of the project asks of pnpm. */
const NEEDS_INSTALL = /(^|\/)package\.json$|pnpm-workspace\.yaml$/;

export interface Dev {
  /** Installs again from the folders, and says what happened. */
  refresh: () => Promise<boolean>;
  project: string;
  /** Stops what the project runs on: its database, when it has one. */
  stop: () => Promise<void>;
}

/** Where a project is made: its folder, its name, and whether git of the author must ignore it. */
export interface Place {
  base: string;
  name: string;
  ignored: boolean;
}

/**
 * Makes the test project if it is not there and installs the extension. The result is what `run`
 * keeps up to date, and what the tests call.
 */
export async function startDev(input: DevInput, place?: Place): Promise<Dev | undefined> {
  const folder = input.folder;
  const main = await load(folder);
  const { base, name, ignored } = place ?? {
    base: join(folder, DEV_FOLDER),
    name: PROJECT,
    ignored: true,
  };
  const project = join(base, name);
  let first = !existsSync(join(project, "package.json"));
  // The packages are installed at the first install, then when a package.json changes.
  let installed = false;
  await mkdir(base, { recursive: true });
  // What the author must not commit: the project, with its packages.
  if (ignored) await writeFile(join(base, ".gitignore"), "*\n");
  // The pieces come with the project, or not at all: none is added later.
  const pieces = piecesOf(main, await required(main, input.with), input.settings);
  if (!first && !ignored && lackingPiece(project, base, pieces) !== undefined) {
    // The witness project of `check` is not the author's to know: made again.
    await rm(project, { recursive: true, force: true });
    first = true;
  }
  if (first) {
    input.out(`Making the test project in ${project}\n`);
    await createProject(project, input, `${main.extension.name} test`, pieces);
  } else {
    const lacks = lackingPiece(project, base, pieces);
    if (lacks !== undefined) throw new ExtensionError(lacks);
  }
  const withDatabase = piecesIn(project).includes("database");
  let database: Database | undefined;
  let pushed = false;

  const refresh = async () => {
    // Read again: what was saved since.
    const now = await load(folder);
    const others = await required(now, input.with);
    const lacks = lackingPiece(project, base, piecesOf(now, others, input.settings));
    if (lacks !== undefined) {
      input.err(`✗ ${lacks}\n`);
      return false;
    }
    const result = await installInto(project, input, now, others);
    for (const problem of result.problems) input.err(`✗ ${problem}\n`);
    for (const warning of result.warnings) input.out(`! ${warning}\n`);
    if (result.problems.length > 0) return false;
    const packages = result.changed.some((path) => NEEDS_INSTALL.test(path));
    if (packages || !installed) {
      input.out("pnpm install\n");
      if (!(await input.command("pnpm", ["install", "--no-frozen-lockfile"], project)).ok) {
        input.err("✗ pnpm install failed in the test project\n");
        return false;
      }
      installed = true;
    }
    if (withDatabase) {
      database ??= await (input.database ?? startDatabase)({
        root: base,
        project,
        command: input.command,
        say: input.out,
        cache: input.cache ?? cacheFolder(),
      });
      // `push` takes the tables as the project declares them: nothing to migrate while it is written.
      if (!pushed || result.changed.some((path) => path.startsWith("packages/db/"))) {
        input.out("Updating the tables of the test project\n");
        const pushing = await input.command(
          "pnpm",
          [
            "--filter",
            "@repo/db",
            "exec",
            "node",
            "--env-file-if-exists=.env",
            "node_modules/drizzle-kit/bin.cjs",
            "push",
            "--force",
          ],
          project,
          { quiet: true },
        );
        if (!pushing.ok) {
          input.err(
            `✗ The tables could not be made: ${pushing.output.trim().split("\n").slice(-4).join(" | ")}\n`,
          );
          return false;
        }
        pushed = true;
      }
    }
    input.out(
      result.changed.length === 0
        ? "Nothing changed in the test project.\n"
        : `Installed ${now.extension.id}: ${result.changed.length} files written.\n`,
    );
    return true;
  };
  // A database started and then a step that fails: it is stopped, not left running behind the author.
  const failed = async () => {
    await database?.stop();
    return undefined;
  };
  if (
    !(await refresh().catch(async (error: unknown) => {
      await database?.stop();
      throw error;
    }))
  ) {
    return failed();
  }
  // Bootstrap writes the .env of the API: where it is missing, an earlier run failed before it.
  const bootstrapped = withDatabase || existsSync(join(project, "apps/api/.env"));
  if (!bootstrapped && !(await input.command("pnpm", ["bootstrap"], project)).ok) {
    input.err("✗ pnpm bootstrap failed in the test project\n");
    return failed();
  }
  return {
    refresh,
    project,
    stop: async () => {
      await database?.stop();
    },
  };
}

/** How long a burst of saves is waited out before installing again. */
const QUIET_MS = 300;

/** The command in a terminal: runs the server of the test project and installs at each save. */
export async function runDev(input: DevInput): Promise<number> {
  // Asked first: making the project takes minutes, and its API waits for its Valkey without a word.
  const queue = await queueOf(input.folder, join(input.folder, DEV_FOLDER, PROJECT), input);
  if ("problem" in queue) {
    input.err(`✗ ${queue.problem}\n`);
    return 1;
  }
  const dev = await startDev(input);
  if (!dev) return 1;
  const server = spawn("pnpm", ["--filter", APP, "dev"], {
    cwd: dev.project,
    env: { ...process.env, ...queue.env },
    stdio: "inherit",
  });
  input.out(
    `The extension runs in the test project on http://localhost:${input.port}. Save a file to install it again. Press Ctrl+C to stop.\n`,
  );
  let timer: NodeJS.Timeout | undefined;
  let running = Promise.resolve(true);
  const watchers = [input.folder, ...input.with].map((folder) =>
    watch(folder, { recursive: true }, (_event, name) => {
      const file = name ?? "";
      if (
        file.startsWith(DEV_FOLDER) ||
        file.startsWith("node_modules") ||
        file.startsWith(".git")
      ) {
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        running = running.then(() =>
          dev.refresh().catch((error: unknown) => {
            // A file that cannot be read is said with its name: the author fixes it and saves.
            input.err(`✗ ${messageOf(error)}\n`);
            return false;
          }),
        );
      }, QUIET_MS);
    }),
  );
  await new Promise<void>((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
    server.once("exit", () => resolve());
  });
  for (const watcher of watchers) watcher.close();
  clearTimeout(timer);
  server.kill();
  await dev.stop();
  return 0;
}
