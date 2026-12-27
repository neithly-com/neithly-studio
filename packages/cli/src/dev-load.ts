import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { buildPlans, planCombinations, type BuildDefinition } from "@repo/extensions/build";
import { type Extension, extensionSchema } from "@repo/extensions/extension";

import { messageOf, splitPair } from "#src/dev-process";
import { definitionIn, ExtensionError, readExtension } from "#src/extension";

export interface Loaded {
  extension: Extension;
  definition: BuildDefinition;
  files: Record<string, string>;
  folder: string;
}

/** Reads an extension's folder as `build` does, with the manifest the tool reads. */
export async function load(folder: string): Promise<Loaded> {
  const { files } = await readExtension(folder);
  const definition = definitionIn(files);
  if (!definition) throw new ExtensionError(`No extension.ts in ${folder}`);
  if (files["extension.json"] === undefined) {
    throw new ExtensionError(
      `No extension.json in ${folder}: run \`neithly-studio extension init\``,
    );
  }
  let manifest: unknown;
  try {
    manifest = JSON.parse(files["extension.json"]);
  } catch (error) {
    throw new ExtensionError(`${folder}/extension.json is not JSON: ${messageOf(error)}`);
  }
  const parsed = extensionSchema.safeParse(manifest);
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    throw new ExtensionError(
      `${folder}/extension.json: ${issue?.path.join(".") ?? ""} ${issue?.message ?? "is not valid"}`,
    );
  }
  return { extension: parsed.data, definition, files, folder };
}

/**
 * The extensions this one requires, found among the folders `--with` gives, and the folders beside
 * the extension: the registry is not read by the command (#2060). Those they require come too.
 */
export async function required(main: Loaded, given: readonly string[]): Promise<Loaded[]> {
  const candidates = new Map<string, string>();
  const parent = dirname(main.folder);
  const beside = await readdir(parent, { withFileTypes: true }).catch(() => []);
  for (const entry of beside) {
    if (entry.isDirectory()) candidates.set(join(parent, entry.name), join(parent, entry.name));
  }
  for (const folder of given) candidates.set(folder, folder);

  const found = new Map<string, Loaded>();
  const idOf = async (folder: string) => {
    try {
      const text = await readFile(join(folder, "extension.json"), "utf8");
      const parsed: unknown = JSON.parse(text);
      const id =
        typeof parsed === "object" && parsed !== null && "id" in parsed ? parsed.id : undefined;
      return typeof id === "string" ? id : undefined;
    } catch {
      return undefined;
    }
  };
  const byId = new Map<string, string>();
  const twice = new Set<string>();
  for (const folder of candidates.values()) {
    const id = await idOf(folder);
    if (id === undefined || folder === main.folder) continue;
    if (byId.has(id)) twice.add(id);
    byId.set(id, folder);
  }
  const visit = async (extension: Extension, from: string) => {
    for (const requirement of extension.requires ?? []) {
      if (!("extension" in requirement) || found.has(requirement.extension)) continue;
      const folder = byId.get(requirement.extension);
      if (twice.has(requirement.extension)) {
        throw new ExtensionError(
          `${requirement.extension} is in two folders beside ${from}: give the one to use with --with <folder> and move the other`,
        );
      }
      if (folder === undefined) {
        throw new ExtensionError(
          `${from} requires ${requirement.extension}, which is not beside it: give its folder with --with <folder>`,
        );
      }
      const loaded = await load(folder);
      found.set(requirement.extension, loaded);
      await visit(loaded.extension, loaded.extension.id);
    }
  };
  await visit(main.extension, main.extension.id);
  // What an extension needs is installed before it.
  const ordered: Loaded[] = [];
  const placed = new Set<string>();
  const place = (loaded: Loaded) => {
    if (placed.has(loaded.extension.id)) return;
    placed.add(loaded.extension.id);
    for (const requirement of loaded.extension.requires ?? []) {
      const needed = "extension" in requirement ? found.get(requirement.extension) : undefined;
      if (needed) place(needed);
    }
    ordered.push(loaded);
  };
  for (const loaded of found.values()) place(loaded);
  return ordered;
}

/** The settings a plan is for: those given as `name=value`, else the default of each. */
export function chosenSettings(
  definition: BuildDefinition,
  given: readonly string[],
): Record<string, boolean | string> {
  const asked = new Map(given.map(splitPair));
  for (const name of asked.keys()) {
    const setting = definition.settings?.[name];
    if (setting === undefined || !["boolean", "choice"].includes(setting.type)) {
      throw new ExtensionError(
        `--set ${name}: the plans differ by the booleans and choices of extension.ts: ${
          Object.entries(definition.settings ?? {})
            .filter(([, each]) => each.type === "boolean" || each.type === "choice")
            .map(([each]) => each)
            .join(", ") || "it has none"
        }`,
      );
    }
  }
  const chosen: Record<string, boolean | string> = {};
  for (const [name, setting] of Object.entries(definition.settings ?? {})) {
    if (setting.type === "boolean") {
      const value = asked.get(name);
      if (value !== undefined && value !== "true" && value !== "false") {
        throw new ExtensionError(`--set ${name}=${value}: a boolean is true or false`);
      }
      chosen[name] = value === undefined ? (setting.default ?? false) : value === "true";
    } else if (setting.type === "choice") {
      const value = asked.get(name) ?? setting.default ?? setting.options[0] ?? "";
      if (!setting.options.includes(value)) {
        throw new ExtensionError(`--set ${name}=${value}: one of ${setting.options.join(", ")}`);
      }
      chosen[name] = value;
    }
  }
  return chosen;
}

/** The plan of an extension for the settings chosen, from the files as they are now. */
export function planOf(loaded: Loaded, given: readonly string[]) {
  const chosen = chosenSettings(loaded.definition, given);
  const built = buildPlans(loaded.definition, loaded.files);
  const at = planCombinations(loaded.definition.settings).findIndex((combination) =>
    Object.entries(combination).every(([name, value]) => chosen[name] === value),
  );
  const plan = built.plans[at < 0 ? 0 : at]?.plan;
  return { plan, problems: built.problems, chosen };
}

/** Whether the plan of an extension makes a table: then the project it runs in has a database. */
export function hasTables(loaded: Loaded, given: readonly string[]) {
  const plan = planOf(loaded, given).plan;
  return plan?.operations.some((operation) => operation.op === "table") ?? false;
}
