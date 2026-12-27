import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LOCK_FILE, readLock } from "@repo/extensions/apply";

import { type DevInput, type Place, startDev } from "#src/dev";
import type { Command } from "#src/dev-process";
import { checkExtensionFolder } from "#src/extension";
import type { AddOptions } from "#src/sharing/add";
import { checkShared } from "#src/sharing/check";

/**
 * `neithly-studio extension check` in three levels (ADR 0107), each said by its name: the files read
 * as they are, then the extension built in a witness project (the starter of the tool, where it is
 * installed as the tool installs it, then linted, type-checked and built), then its own tests.
 */

export const LEVELS = ["files", "build", "tests"] as const;
export type Level = (typeof LEVELS)[number];

export const isLevel = (name: string): name is Level => LEVELS.some((level) => level === name);

const TITLES: Record<Level, string> = {
  files: "Level 1, the files",
  build: "Level 2, the build in a witness project",
  tests: "Level 3, the tests",
};

export interface CheckInput extends Omit<DevInput, "port"> {
  /** Only this level, else the three in order. */
  level?: Level | undefined;
  /** Where the other extensions are read, to compare what they share; not compared without it. */
  network?: Omit<AddOptions, "from"> | undefined;
}

/**
 * The file and the line of an error of a tool, as the extension names them: `src/a.ts:12`. Two
 * shapes: a path from the project (`packages/<name>/src/a.ts(12,5)`), and what turbo prints with
 * `--output-logs=errors-only`, `<package>:<task>: src/a.ts(12,5)`, a path from the package. The
 * application of the witness project is left out: its files are not the extension's.
 */
const LOCATION =
  /(?:packages\/[^/\s]+\/|^(?!(?:@repo\/)?api:)[^\s:]+:[\w:-]+:\s+(?:\.\/)?)([^\s(:]+\.\w+)[(:](\d+)/;

/**
 * What a failed command said, as lines that name a file of the extension and what to do: each
 * line of the output that points at a file of its package, else the end of the output.
 */
export function problemsOf(output: string, what: string): string[] {
  const found = new Set<string>();
  for (const line of output.split("\n")) {
    const match = LOCATION.exec(line);
    if (!match) continue;
    const [, file = "", at = ""] = match;
    const message = line.slice(line.indexOf(file) + file.length).replace(/^[(:\d,)\s]+/, "");
    found.add(`${file}:${at} ${message.trim()}`.trim());
  }
  if (found.size > 0) {
    return [...found].slice(0, 20).map((line) => `${line}. Fix that line, then check again.`);
  }
  // The summary turbo prints at the end says nothing of the cause: what the failed task printed does.
  const tail = output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !/^(Tasks|Cached|Time|Summary|Failed):|run failed/.test(line))
    .slice(-15)
    .join(" | ");
  return [`${what} failed and names no file of the extension: ${tail || "no output"}`];
}

/**
 * The witness project is made in the temporary folder of the machine, one per extension, kept from
 * one check to the next: lint ignores every file under a folder that a parent `.gitignore` ignores,
 * so a project under the hidden folder of `extension dev` would have "No files found to lint".
 */
function witnessPlace(folder: string): Place {
  const key = createHash("sha1").update(folder).digest("hex").slice(0, 12);
  return {
    base: join(tmpdir(), "neithly-studio-check", key),
    name: "check-project",
    ignored: false,
  };
}

/**
 * What the witness project checks: the packages of the extension (and of those it requires) and the
 * application that uses them. The rest of the starter is the tool's, not the author's: a defect of
 * it would fail every check, with nothing for the author to fix.
 */
async function scopeOf(project: string) {
  try {
    const lock = readLock(await readFile(join(project, LOCK_FILE), "utf8"));
    const keys = Object.keys(lock.extensions);
    return keys.length === 0
      ? []
      : ["--filter=api", ...keys.map((key) => `--filter=./packages/${key}`)];
  } catch {
    // A project with no readable lock (nothing was installed) is checked whole: slower, never less strict.
    return [];
  }
}

/** Level 1: the extension read as it is, then beside what the others it imports share today. */
async function files({ folder, network }: CheckInput) {
  const own = await checkExtensionFolder(folder);
  const shared = network && (await checkShared(folder, network));
  return {
    problems: [...own.problems, ...(shared?.problems ?? [])],
    notes: [...own.notes, ...(shared?.notes ?? [])],
  };
}

/** Level 2: installed in a witness project, then what the project checks of its code. */
async function build(input: CheckInput): Promise<string[]> {
  const errors: string[] = [];
  const dev = await startDev(
    {
      ...input,
      port: 3000,
      // The progress of the witness project is not the check's to say: what fails is.
      out: () => {},
      err: (text) => errors.push(text.replace(/^✗ /, "").trim()),
    },
    witnessPlace(input.folder),
  );
  if (!dev) return errors.length > 0 ? errors : ["The witness project could not be made"];
  try {
    const run = await input.command(
      "pnpm",
      [
        "turbo",
        "run",
        "lint",
        "typecheck",
        "build",
        "--output-logs=errors-only",
        ...(await scopeOf(dev.project)),
      ],
      dev.project,
      { quiet: true },
    );
    if (!run.ok) return problemsOf(run.output, "The build in the witness project");
    // Tables: the witness database already made them (`drizzle-kit push`), so what is left to prove
    // is that the migration the tool would write for them can be made: applying it again would only
    // say that the tables exist.
    if (existsSync(join(dev.project, "packages/db/drizzle.config.ts"))) {
      const done = await input.command(
        "pnpm",
        ["--filter", "@repo/db", "db:generate", "--name", "check"],
        dev.project,
        { quiet: true },
      );
      if (!done.ok) return problemsOf(done.output, "The migration of the tables");
    }
    return [];
  } finally {
    await dev.stop();
  }
}

/** Level 3: the tests of the extension, as its own `test` script runs them. */
async function tests(input: CheckInput): Promise<string[] | "none"> {
  const manifest = await readFile(join(input.folder, "package.json"), "utf8").catch(() => "{}");
  let script: unknown;
  try {
    const parsed: unknown = JSON.parse(manifest);
    const scripts =
      typeof parsed === "object" && parsed !== null && "scripts" in parsed ? parsed.scripts : {};
    script =
      typeof scripts === "object" && scripts !== null && "test" in scripts
        ? scripts.test
        : undefined;
  } catch {
    return ["package.json is not JSON: fix it, then check again"];
  }
  if (typeof script !== "string") return "none";
  const run = await input.command("pnpm", ["run", "test"], input.folder, { quiet: true });
  return run.ok ? [] : problemsOf(run.output, "The tests");
}

/** Runs the levels asked, in order; a level that fails stops those after it. Exit code 0 or 1. */
export async function checkExtensionFully(input: CheckInput): Promise<number> {
  let failed = false;
  for (const level of LEVELS) {
    if (input.level !== undefined && input.level !== level) continue;
    const skipped = failed;
    let problems: string[] | "none" = [];
    // What a level could not look at: said, and no failure.
    let notes: string[] = [];
    if (!skipped) {
      if (level === "files") ({ problems, notes } = await files(input));
      else problems = level === "build" ? await build(input) : await tests(input);
    }
    if (skipped) input.out(`- ${TITLES[level]}: not run, fix the level before it first\n`);
    else if (problems === "none") {
      input.out(`- ${TITLES[level]}: no test script in package.json, nothing to run\n`);
    } else if (problems.length === 0) input.out(`✓ ${TITLES[level]}: passes\n`);
    else {
      failed = true;
      input.out(
        `✗ ${TITLES[level]}: fails\n${problems.map((problem) => `  ✗ ${problem}\n`).join("")}`,
      );
    }
    for (const note of notes) input.out(`  ${note}\n`);
  }
  return failed ? 1 : 0;
}

export type { Command };
