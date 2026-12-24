import { BREAKPOINT } from "#src/migrations/sql";

/**
 * What a migration drizzle-kit wrote may do to the rows already there: statements that fail on a
 * table that has rows, or that lose data. drizzle-kit warns of them when it pushes to a database
 * only; `generate`, which the tool runs after each commit that changes the tables, says nothing,
 * and the deploy of Dev was the first to tell (test of 2026-12-14, J33). Read from the SQL, as
 * drizzle-kit 1.0 RC writes it: a statement a person wrote another way may go unseen.
 */

/** As `@repo/schemas` names them, for the API and the console. */
export const MIGRATION_WARNING_KINDS = [
  "not_null_without_default",
  "set_not_null",
  "type_change",
  "drop_column",
  "drop_table",
  "drop_schema",
  "add_check",
  "add_unique",
  "rows_rewritten",
  /** A migration both branches have, whose text the merge changes: the target may have applied it. */
  "migration_rewritten",
] as const;

export type MigrationWarningKind = (typeof MIGRATION_WARNING_KINDS)[number];

export interface MigrationWarning {
  kind: MigrationWarningKind;
  /** The file of the migration, from the root of the repository. */
  path: string;
  table: string;
  /** None for a table or a schema dropped, or a check added. */
  column?: string;
  /** The name of the check or the unique constraint added. */
  constraint?: string;
}

/** A name as drizzle-kit quotes it: it puts the name between quotes as it is. */
const NAME = String.raw`"([^"]+)"`;
/** A table, its schema before it when it is not `public`. */
const TABLE = String.raw`(?:"[^"]+"\.)?${NAME}`;

const ADD_COLUMN = new RegExp(String.raw`^ALTER TABLE ${TABLE} ADD COLUMN ${NAME}(.*)$`, "is");
const ALTER_COLUMN = new RegExp(
  String.raw`^ALTER TABLE ${TABLE} ALTER COLUMN ${NAME} SET (NOT NULL|DATA TYPE)\b`,
  "i",
);
const DROP_COLUMN = new RegExp(String.raw`^ALTER TABLE ${TABLE} DROP COLUMN ${NAME}`, "i");
/**
 * A whole schema: its tables go with it when CASCADE says so, and a push from Git can bring it
 * (a `schema.ts` that stops exporting the workflow tables writes `DROP SCHEMA "wf"`). The name
 * of the schema stands in the `table` of the warning.
 */
const DROP_SCHEMA = new RegExp(String.raw`^DROP SCHEMA (?:IF EXISTS )?${NAME}`, "i");
const DROP_TABLE = new RegExp(String.raw`^DROP TABLE ${TABLE}`, "i");
/** A check or a unique constraint added to a table already there: its rows may break it (J23). */
const ADD_CHECK = new RegExp(String.raw`^ALTER TABLE ${TABLE} ADD CONSTRAINT ${NAME} CHECK\b`, "i");
const ADD_UNIQUE = new RegExp(
  String.raw`^ALTER TABLE ${TABLE} ADD CONSTRAINT ${NAME} UNIQUE( NULLS NOT DISTINCT)?\s*\(${NAME}\)`,
  "i",
);

/**
 * Rows the migration rewrites: a value given to those that have none, a foreign key's orphans
 * emptied (the page that fixes a refused migration writes them, ADR 0087). Staging and
 * Production run it on their own rows, which may differ.
 */
const UPDATE_ROWS = new RegExp(String.raw`^UPDATE ${TABLE} SET ${NAME} =`, "i");

/** What gives a column added a value on each row already there. */
const FILLED = /\bDEFAULT\b|\bGENERATED\b|\b(?:small|big)?serial\b/i;

/**
 * Whether a column added needs a value on each row already there: NOT NULL or a primary key, with
 * nothing that fills it (a default, an identity, a generated value, a serial). drizzle-kit writes
 * no NOT NULL beside those, but a person may.
 */
function needsValues(definition: string) {
  if (!/\bNOT NULL\b|\bPRIMARY KEY\b/i.test(definition)) return false;
  return !FILLED.test(definition);
}

/** The statements of a migration, without its comments: drizzle-kit breaks between two. */
function statementsOf(sql: string) {
  return sql
    .split(BREAKPOINT)
    .flatMap((part) => part.split(/;[ \t]*(?:\r?\n|$)/))
    .map((part) =>
      part
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter((statement) => statement !== "");
}

/** What one statement may do to the rows there, if anything. */
function warningOf(
  statement: string,
  path: string,
  empty: ReadonlySet<string>,
): MigrationWarning | undefined {
  const added = ADD_COLUMN.exec(statement);
  if (added) {
    return needsValues(added[3]!)
      ? { kind: "not_null_without_default", path, table: added[1]!, column: added[2]! }
      : undefined;
  }
  const altered = ALTER_COLUMN.exec(statement);
  if (altered) {
    const kind = altered[3]!.toUpperCase() === "NOT NULL" ? "set_not_null" : "type_change";
    return { kind, path, table: altered[1]!, column: altered[2]! };
  }
  const dropped = DROP_COLUMN.exec(statement);
  if (dropped) return { kind: "drop_column", path, table: dropped[1]!, column: dropped[2]! };
  const gone = DROP_TABLE.exec(statement);
  if (gone) return { kind: "drop_table", path, table: gone[1]! };
  const schema = DROP_SCHEMA.exec(statement);
  if (schema) return { kind: "drop_schema", path, table: schema[1]! };
  const check = ADD_CHECK.exec(statement);
  if (check) return { kind: "add_check", path, table: check[1]!, constraint: check[2]! };
  const rewritten = UPDATE_ROWS.exec(statement);
  if (rewritten) {
    return { kind: "rows_rewritten", path, table: rewritten[1]!, column: rewritten[2]! };
  }
  const unique = ADD_UNIQUE.exec(statement);
  // A column the migration adds without a value holds nulls only, which are never two the same,
  // unless NULLS NOT DISTINCT says they are.
  if (unique && (unique[3] || !empty.has(JSON.stringify([unique[1], unique[4]])))) {
    return {
      kind: "add_unique",
      path,
      table: unique[1]!,
      column: unique[4]!,
      constraint: unique[2]!,
    };
  }
  return undefined;
}

/**
 * The warnings of a migration file, in the order of its statements, each once: drizzle-kit changes
 * a column's type twice when it makes an enum again (to text, then to the enum).
 */
export function migrationWarnings(path: string, sql: string): MigrationWarning[] {
  const warnings = new Map<string, MigrationWarning>();
  const statements = statementsOf(sql);
  // The columns it adds that start empty: no default, nothing generated.
  const empty = new Set(
    statements.flatMap((statement) => {
      const column = ADD_COLUMN.exec(statement);
      return column && !FILLED.test(column[3]!) ? [JSON.stringify([column[1], column[2]])] : [];
    }),
  );
  for (const statement of statements) {
    const warning = warningOf(statement, path, empty);
    if (!warning) continue;
    const key = JSON.stringify([warning.kind, warning.table, warning.column, warning.constraint]);
    if (!warnings.has(key)) warnings.set(key, warning);
  }
  return [...warnings.values()];
}

/**
 * A statement that removes the schema of the workflow engine, or a table in it, as drizzle-kit
 * writes it (quoted, one table a statement): a hand-written variant may go unseen.
 */
const ENGINE_DROP = /^DROP (?:SCHEMA (?:IF EXISTS )?"wf"|TABLE (?:IF EXISTS )?"wf"\.)/i;

/**
 * The statements of a migration the tool wrote that remove the workflow engine (its runs, its
 * registry, its events). A `schema.ts` that stops exporting `@repo/workflow/tables` makes
 * drizzle-kit write them, whoever changed it: a push from Git, a merge, a file taken away. The
 * tool never commits those of its own accord (the owner's decision of 2026-12-23): a person who
 * means to remove the engine writes that migration with drizzle-kit on their machine and commits
 * it with the schema, so that the tool has nothing left to write.
 */
export function engineDrops(sql: string) {
  return statementsOf(sql).filter((statement) => ENGINE_DROP.test(statement));
}

/** What a warning says in the output of the step, in English as the rest of it. */
const SAID: Record<MigrationWarningKind, (table: string, constraint?: string) => string> = {
  not_null_without_default: (table) =>
    `NOT NULL without a default, which fails when "${table}" has rows`,
  set_not_null: (table) => `set NOT NULL, which fails when a row of "${table}" has none`,
  type_change: () =>
    "type changed, which fails when a value does not convert, and may round or cut the others",
  drop_column: () => "dropped, with its values",
  drop_table: () => "dropped, with its rows",
  drop_schema: (schema) =>
    schema === "wf"
      ? "schema dropped, with all the tables of the workflow engine and their runs: the application no longer starts without them"
      : "schema dropped, with all its tables and their rows",
  add_check: (table, constraint) =>
    `check "${constraint}" added, which fails when a row of "${table}" breaks it`,
  add_unique: (table) => `made unique, which fails when two rows of "${table}" share a value`,
  rows_rewritten: (table) =>
    `values written to the rows of "${table}" that are there: other environments run it on their own rows`,
  migration_rewritten: () =>
    "rewritten after it may have been applied: a database made new later replays this text, not the one Dev ran",
};

/** The lines of the step's output that say them. */
export function warningLines(warnings: MigrationWarning[]) {
  if (warnings.length === 0) return "";
  return `Check before it is deployed:\n${warnings
    .map(
      (warning) =>
        `  ${warning.column === undefined ? warning.table : `${warning.table}.${warning.column}`}: ${SAID[warning.kind](warning.table, warning.constraint)}\n`,
    )
    .join("")}`;
}
