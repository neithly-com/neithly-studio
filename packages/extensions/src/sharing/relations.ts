import type { BuiltPlan } from "../build";
import { compareVersions, parseVersion, versionInRange } from "../versions";
import { sharedImports } from "./imports";

/** The extensions the files a module installs import, each with whether it does without it. */
export function importedBy(
  files: Readonly<Record<string, string>>,
  plans: BuiltPlan[],
): ReadonlyMap<string, { optional: boolean }> {
  const copied = new Set(
    plans.flatMap(({ plan }) =>
      plan.operations.flatMap((each) => (each.op === "files" ? each.paths : [])),
    ),
  );
  const imported = new Map<string, { optional: boolean }>();
  for (const path of copied) {
    if (!/\.tsx?$/.test(path)) continue;
    for (const { id, optional } of sharedImports(files[path] ?? "")) {
      // Needed in one file, it is needed.
      imported.set(id, { optional: optional && imported.get(id)?.optional !== false });
    }
  }
  return imported;
}

type Json = Record<string, unknown>;
type Relation = { extension?: string; range?: string };

const isRelation = (value: unknown): value is Relation =>
  typeof value === "object" && value !== null;
const relationsOf = (list: unknown) => (Array.isArray(list) ? list.filter(isRelation) : []);

/**
 * The range that goes with a version an author writes against: what is written stays while it takes
 * it, but `^1.2.0` follows to `^1.3.0`, whose new functions the code may use.
 */
function rangeFor(written: string | undefined, version: string | undefined) {
  if (version === undefined) return written;
  if (written === undefined || !versionInRange(version, written)) {
    // Only the range that names a preview takes it.
    return parseVersion(version)?.pre ? version : `^${version}`;
  }
  const from = written.startsWith("^") ? parseVersion(written.slice(1)) : undefined;
  const to = parseVersion(version);
  const isLater = from !== undefined && to !== undefined && compareVersions(to, from) > 0;
  return isLater ? `^${version}` : written;
}

/**
 * The `requires` and `integrates` that the imports say (ADR 0109), beside those the author wrote for
 * what no import tells: a capability, a screen that plugs into another. `versions` are those the
 * author writes against, as `extension add` brought them.
 */
export function relationsIn(
  imported: ReturnType<typeof importedBy>,
  written: Json,
  versions: Readonly<Record<string, string>> = {},
): { requires: Relation[]; integrates: Relation[] } {
  const lists = {
    requires: relationsOf(written.requires),
    integrates: relationsOf(written.integrates),
  };
  const rangeOf = (id: string) =>
    [...lists.requires, ...lists.integrates].find((each) => each.extension === id)?.range;
  const listed = (list: keyof typeof lists) => {
    const names = [...imported].filter(([, each]) => each.optional === (list === "integrates"));
    const kept = lists[list].filter(
      ({ extension }) =>
        extension === undefined ||
        !imported.has(extension) ||
        names.some(([id]) => id === extension),
    );
    const missing = names
      .filter(([id]) => !kept.some((each) => each.extension === id))
      .toSorted(([a], [b]) => (a < b ? -1 : 1))
      .map(([id]): Relation => ({ extension: id }));
    return [...kept, ...missing].map((each) => {
      if (each.extension === undefined || !imported.has(each.extension)) return each;
      const range = rangeFor(rangeOf(each.extension), versions[each.extension]);
      return { extension: each.extension, ...(range === undefined ? {} : { range }) };
    });
  };
  return { requires: listed("requires"), integrates: listed("integrates") };
}
