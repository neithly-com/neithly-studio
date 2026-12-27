import { translate } from "@repo/words";

import { type BuildDefinition, type BuiltPlan, manifestSettings } from "./build";
import { withoutComments } from "./code-text";
import { engineVersion, slugOf, toolEngine } from "./extension";
import { announcedBy, sinceOf } from "./permissions";
import { readLocales, readScreens } from "./screens";
import { importedBy, relationsIn } from "./sharing/relations";
import { isShortTable, isShortWriting, SHARING_SINCE, SHORT_WRITING_SINCE } from "./short-writing";
import { DESCRIPTION_KEY, translationsOf } from "./type-texts";

/**
 * The `extension.json` that the code of a module says (ADR 0099): `extension.ts` presents it, its
 * plans say what it touches, its tables which columns are secret. What only the manifest says stays,
 * so that one written by hand is still read.
 */

type Json = Record<string, unknown>;

/** What `defineExtension` holds for `build` alone: no manifest has it. */
const NOT_SAID = new Set(["kind", "include", "exclude", "settings", "engines", "permissions"]);

/** The columns of a table written as `passwordHash: secret(…)`, by their key in the code. */
function secretsOf(text: string) {
  const columns = withoutComments(text).matchAll(/\b(\w+)["']?\s*:\s*secret\s*\(/g);
  return [...columns].map((found) => found[1] ?? "");
}

/** The secret columns of the tables of a module, by file, as `secretColumns` of a manifest. */
export function secretColumnsIn(files: Readonly<Record<string, string>>, plans: BuiltPlan[]) {
  const tables = new Set(
    plans.flatMap(({ plan }) =>
      plan.operations.flatMap((each) => (each.op === "table" ? [each.file] : [])),
    ),
  );
  return Object.fromEntries(
    Object.entries(files)
      .filter(([file, text]) => tables.has(file) && isShortTable(text))
      .map(([file, text]) => [file, secretsOf(text)] as const)
      .filter(([, columns]) => columns.length > 0),
  );
}

/** What the plans and the screens of a module do, as the manifest announces it before an install. */
function permissionsIn(files: Readonly<Record<string, string>>, plans: BuiltPlan[]) {
  const lists = {
    tables: new Set<string>(),
    routes: new Set<string>(),
    env: new Set<string>(),
    hooks: new Set<string>(),
    events: new Set<string>(),
    workflows: new Set<string>(),
    services: new Set<string>(),
    asks: new Set<string>(),
    answers: new Set<string>(),
    screens: new Set(readScreens({ ...files }).screens.map((screen) => screen.at)),
  };
  for (const operation of plans.flatMap(({ plan }) => plan.operations)) {
    const { list, name } = announcedBy(operation);
    if (list !== undefined) lists[list].add(name);
  }
  return Object.fromEntries(Object.entries(lists).map(([list, names]) => [list, [...names]]));
}

/** The oldest version of the tool that has all that a module uses, if it asks for one. */
function toolNeeded(files: Readonly<Record<string, string>>, plans: BuiltPlan[]) {
  const short = Object.entries(files).some(
    ([path, text]) => path.endsWith(".ts") && isShortWriting(text),
  );
  const points = plans.flatMap(({ plan }) =>
    plan.operations.map((each) => sinceOf(announcedBy(each)) ?? ""),
  );
  const shares = importedBy(files, plans).size > 0;
  return (
    [short ? SHORT_WRITING_SINCE : "", shares ? SHARING_SINCE : "", ...points].toSorted().at(-1) ||
    undefined
  );
}

/** The settings of a module as its manifest has them, their labels in each language of the console. */
export function settingsIn(
  { language, settings }: BuildDefinition,
  files: Readonly<Record<string, string>>,
  written: unknown,
) {
  const { messages } = readLocales({ ...files });
  // A label that says each language itself (`{ en, fr }`) is not a text to translate.
  return manifestSettings(settings, written, (label) =>
    label.en === label.fr ? translate(label.en, messages, language) : label,
  );
}

/** The description of a module in each language its `locales/` have it in, as its manifest says. */
export const descriptionsIn = (files: Readonly<Record<string, string>>) =>
  translationsOf(readLocales({ ...files }).messages, DESCRIPTION_KEY);

/** Without the lists and objects that hold nothing: a manifest leaves them out. */
const filled = (value: Json) =>
  Object.fromEntries(
    Object.entries(value).filter(
      ([, each]) =>
        each !== undefined && (typeof each !== "object" || Object.keys(each ?? {}).length > 0),
    ),
  );

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null;
const objectIn = (value: unknown): Json => (isObject(value) ? value : {});

/** The names found, in the order the manifest had them if they are the same ones: no needless diff. */
function inOrder(found: string[], written: unknown): unknown {
  if (!Array.isArray(written) || written.length !== found.length) return found;
  return found.every((name) => written.includes(name)) ? written : found;
}

/**
 * The secret columns of the code, with those the manifest names and the code still has: an author
 * may have written one by hand, and a column too many is hidden where one too few is shown.
 */
function allSecrets(
  found: Record<string, string[]>,
  written: Json,
  files: Readonly<Record<string, string>>,
) {
  const kept = Object.entries(written).flatMap(([file, columns]) => {
    const text = files[file];
    if (text === undefined || !Array.isArray(columns)) return [];
    const keys = new Set(
      [...withoutComments(text).matchAll(/\b(\w+)["']?\s*:/g)].map((key) => key[1]),
    );
    const own = columns.filter((column) => keys.has(column));
    return [[file, [...new Set([...own, ...(found[file] ?? [])])]] as const];
  });
  return filled({ ...found, ...Object.fromEntries(kept) });
}

/** What `extension.ts` says of the presentation of a module: each wins over `extension.json`. */
export const saidBy = (definition: BuildDefinition): Json =>
  filled(Object.fromEntries(Object.entries(definition).filter(([field]) => !NOT_SAID.has(field))));

export function manifestOf(
  definition: BuildDefinition,
  files: Readonly<Record<string, string>>,
  plans: BuiltPlan[],
  written: Json = {},
  versions: Readonly<Record<string, string>> = {},
): Json {
  const engines = { ...objectIn(written.engines), ...definition.engines };
  const asked = toolEngine(engines);
  const needed = toolNeeded(files, plans);
  const announced = objectIn(written.permissions);
  const permissions = Object.entries(permissionsIn(files, plans)).map(
    ([list, names]) => [list, inOrder(names, announced[list])] as const,
  );
  return filled({
    manifest: 2,
    kind: "module",
    id: definition.id,
    name: slugOf(definition.id),
    ...written,
    ...saidBy(definition),
    // After `written`: a translation that is gone from `locales/` goes from the manifest too.
    descriptions: descriptionsIn(files),
    ...relationsIn(importedBy(files, plans), { ...written, ...definition }, versions),
    settings: settingsIn(definition, files, written.settings),
    secretColumns: allSecrets(
      secretColumnsIn(files, plans),
      objectIn(written.secretColumns),
      files,
    ),
    // `network` is the only one the code does not say: its author writes it.
    permissions: filled({
      ...announced,
      ...definition.permissions,
      ...Object.fromEntries(permissions),
    }),
    docs: written.docs ?? (files["README.md"] === undefined ? undefined : { readme: "README.md" }),
    engines: {
      plan: "1",
      ...engines,
      ...(needed !== undefined && (asked === undefined || engineVersion(asked) < needed)
        ? { "neithly-studio": `>=${needed}` }
        : {}),
    },
  });
}
