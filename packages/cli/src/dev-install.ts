import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { type Change, type InstallInput, planInstallSet } from "@repo/extensions/apply";
import { rawProjectFiles } from "@repo/generator/starter-raw";

import type { DevInput } from "#src/dev";
import { chosenSettings, type Loaded, planOf } from "#src/dev-load";
import type { TestPiece } from "#src/dev-pieces";

/** The name of the application the extension is installed in. */
export const APP = "api";

const sourceOf = (loaded: Loaded): InstallInput["source"] => ({
  repository: loaded.extension.id,
  folder: "",
  commit: "0".repeat(40),
});

/** A file of the test project, or undefined where there is none. */
const projectReader = (project: string) => (path: string) => {
  try {
    return readFileSync(join(project, path), "utf8");
  } catch {
    return undefined;
  }
};

/** Writes what differs from the project, and says which files that was. */
async function writeChanges(project: string, changes: readonly Change[]) {
  const written: string[] = [];
  for (const { path, content } of changes) {
    const file = join(project, path);
    if (content === null) {
      if (existsSync(file)) written.push(path);
      await rm(file, { force: true });
      continue;
    }
    // Not written again when it is the same: the dev server restarts on a write, and pnpm
    // would install again for a package.json that did not change.
    if (existsSync(file) && (await readFile(file, "utf8")) === content) continue;
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
    written.push(path);
  }
  return written;
}

/**
 * Installs the extension (and what it requires) in the test project, as the tool does: its plan, its
 * files, the lock. What it wrote, or why it could not.
 */
export async function installInto(
  project: string,
  input: Pick<DevInput, "with" | "settings" | "assets">,
  main: Loaded,
  others: readonly Loaded[],
): Promise<{ problems: string[]; warnings: string[]; changed: string[] }> {
  const problems: string[] = [];
  const inputs: InstallInput[] = [];
  const sdkFiles = input.assets.sdkFiles();
  for (const loaded of [...others, main]) {
    const { plan, problems: built } = planOf(loaded, loaded === main ? input.settings : []);
    problems.push(...built);
    if (plan === undefined) {
      problems.push(`${loaded.extension.id}: no plan for these settings`);
      continue;
    }
    inputs.push({
      extension: loaded.extension,
      plan,
      settings: chosenSettings(loaded.definition, loaded === main ? input.settings : []),
      apps: [{ folder: APP, kind: loaded.extension.targets?.[0] ?? "nestjs" }],
      source: sourceOf(loaded),
      extensionFile: (path) => loaded.files[path],
      projectFile: projectReader(project),
      sdkFiles,
    });
  }
  if (problems.length > 0) return { problems, warnings: [], changed: [] };
  const result = planInstallSet(inputs);
  if (result.problems.length > 0) {
    return { problems: result.problems, warnings: result.warnings, changed: [] };
  }
  return {
    problems: [],
    warnings: result.warnings,
    changed: await writeChanges(project, result.changes),
  };
}

/** The test project, made once: the starter of the tool with an API, installed and ready. */
export async function createProject(
  project: string,
  input: DevInput,
  title: string,
  pieces: readonly TestPiece[],
) {
  const { path: base, cleanup } = await input.assets.base();
  try {
    const files = rawProjectFiles(
      title,
      { pieces, apps: [{ id: APP, port: input.port }] },
      { base },
    );
    for (const { path, content } of files) {
      await mkdir(dirname(join(project, path)), { recursive: true });
      await writeFile(join(project, path), content);
    }
  } finally {
    await cleanup();
  }
}
