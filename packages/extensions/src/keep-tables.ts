import type { LockedExtension } from "./lock";
import { messageText } from "./messages";
import type { Plan } from "./plan";
import { linkedNames } from "./type-keys";

// What an extension that works on tables of the project (ADR 0100) leaves in it: what it asks, in the
// lock, and its own tables once it goes.

/** Where the tables of a module removed without its data are kept, by slug. */
export const KEPT_FOLDER = "packages/db/src/kept";
/** The name of a kept table file in its folder: its name without folders nor extension. */
export const keptName = (file: string) =>
  file.slice(file.lastIndexOf("/") + 1).replace(/\.ts$/, "");
/** Where the declaration of a kept table of `slug` is, from its file in the module. */
export const keptPath = (slug: string, file: string) =>
  `${KEPT_FOLDER}/${slug}/${keptName(file)}.ts`;

/** Whether an extension works on tables of the project. */
export const asksTables = ({ types, people }: Pick<LockedExtension, "types" | "people">) =>
  types !== undefined || people !== undefined;

/** What the lock keeps of what a plan asks of the tables; nothing for one that asks nothing. */
export function lockedNeeds(plan: Plan): Pick<LockedExtension, "types" | "people"> {
  const types = plan.operations.flatMap((each) =>
    each.op === "type"
      ? [
          {
            file: each.file,
            label: each.label,
            unique: each.unique,
            // Written only when true, so that the lock of a required type does not change.
            ...(each.optional ? { optional: true as const } : {}),
            columns: each.columns,
          },
        ]
      : [],
  );
  const asked = plan.operations.flatMap((each) => (each.op === "people" ? [each.columns] : []));
  // A column asked by two files is one: the build refuses it asked in two ways.
  const people = [...new Map(asked.flat().map((need) => [need.name, need])).values()];
  return { ...(types.length > 0 ? { types } : {}), ...(asked.length > 0 ? { people } : {}) };
}

/**
 * A table kept with the foreign keys of the project in place of what it points at a row with
 * (`people.link()`): `types` says the type of each name. Undefined when the project has none.
 */
export type RealLinks = (
  path: string,
  text: string,
  types: Readonly<Record<string, string>>,
) => string | undefined;

/** The tables of an extension that goes, as the project keeps them. */
export function keptTables({
  slug,
  locked,
  projectFile,
  realLinks,
}: {
  slug: string;
  locked: LockedExtension;
  projectFile: (path: string) => string | undefined;
  realLinks: RealLinks | undefined;
}) {
  const problems: string[] = [];
  const warnings: string[] = [];
  const files: { path: string; content: string }[] = [];
  const folder = `packages/${slug}`;
  const own = Object.fromEntries(
    locked.files.flatMap((file) => {
      const text = file.endsWith(".ts") ? projectFile(`${folder}/${file}`) : undefined;
      return text === undefined ? [] : [[file, text]];
    }),
  );
  for (const table of locked.tables) {
    const path = keptPath(slug, table.file);
    const declared = projectFile(`${folder}/${table.file}`);
    if (declared === undefined) {
      problems.push(`${folder}/${table.file} is not there: the table ${table.name} cannot be kept`);
      continue;
    }
    const types = asksTables(locked) ? linkedNames(own, table.file, slug) : {};
    const content = Object.keys(types).length > 0 ? realLinks?.(path, declared, types) : declared;
    if (content === undefined) {
      problems.push(messageText({ code: "linkUnknown", table: table.name }));
      continue;
    }
    // Its links to the tables of the project aside, which are where they were.
    if (/from "\.{1,2}\/(?!\.\.\/tables\/)/.test(content)) {
      warnings.push(
        `${table.file} imports other files of the module: check ${KEPT_FOLDER}/${slug} builds`,
      );
    }
    files.push({ path, content });
  }
  return { files, problems, warnings };
}
