import { z } from "zod";

import { slugOf } from "./extension";
import { columnsOf, tableNameOf } from "./tables";

/**
 * The secret columns of the modules the tool made before their manifest said so, by the slug of
 * the module: a project that has one keeps it protected without installing it again. The same
 * shape as `secretColumns` of a manifest.
 */
const BEFORE_THE_MANIFEST: Record<string, Record<string, string[]>> = {
  "basic-auth": { "src/users.table.ts": ["passwordHash"] },
};

const tableList = z.array(z.object({ name: z.string(), file: z.string() })).default([]);

/**
 * What of the lock this needs, and no more: a lock written by an older tool lacks fields the whole
 * schema asks for, and must still protect its secrets.
 */
const lockSecretsSchema = z.object({
  extensions: z
    .record(
      z.string(),
      z.object({
        id: z.string(),
        tables: tableList,
        secretColumns: z.record(z.string(), z.array(z.string())).optional(),
      }),
    )
    .default({}),
  kept: z
    .record(
      z.string(),
      z.object({
        tables: tableList,
        secretColumns: z.record(z.string(), z.array(z.string())).optional(),
      }),
    )
    .optional(),
});

/**
 * The tables of a project that hold secrets, as a path of the project and the keys of the secret
 * columns: from the lock, from what each module's manifest said when it was added, or where it
 * said nothing from what the tool knows of that module. A module removed with its data kept
 * (`lock.kept`) still has its rows, so its tables count too.
 */
export function secretTablesOf(lockText: string): { path: string; keys: string[] }[] {
  // A lock that cannot be read says nothing of its secrets: it throws, and the tool gives no rows
  // rather than guess that there are none.
  const lock = lockSecretsSchema.parse(JSON.parse(lockText));
  const found: { path: string; keys: string[] }[] = [];
  for (const [slug, locked] of Object.entries(lock.extensions)) {
    const declared = locked.secretColumns ?? BEFORE_THE_MANIFEST[slugOf(locked.id)] ?? {};
    for (const table of locked.tables) {
      const keys = declared[table.file];
      if (keys) found.push({ path: `packages/${slug}/${table.file}`, keys });
    }
  }
  for (const [slug, kept] of Object.entries(lock.kept ?? {})) {
    const declared = kept.secretColumns ?? BEFORE_THE_MANIFEST[slug.split("--").pop()!] ?? {};
    for (const table of kept.tables) {
      const keys = declared[table.file];
      if (keys) {
        const name = table.file.split("/").pop();
        found.push({ path: `packages/db/src/kept/${slug}/${name}`, keys });
      }
    }
  }
  return found;
}

/**
 * The table a file declares and the names its secret columns have in the database (a person may
 * have renamed them: the file says), or nothing when it declares no table.
 */
export function secretColumnsOf(content: string, keys: string[]) {
  const table = tableNameOf(content);
  if (table === undefined) return undefined;
  const columns = columnsOf(content)
    .filter((column) => keys.includes(column.key))
    .map((column) => column.name);
  return { table, columns };
}
