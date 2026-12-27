import { BREAKPOINT, unquote } from "#src/migrations/sql";

/**
 * What a migration drizzle-kit wrote may do to the rows already there: statements that fail on a
 * table that has rows, or that lose data. drizzle-kit warns of them when it pushes to a database
 * only; `generate`, which the tool runs after each commit that changes the tables, says nothing,
 * and the deploy of Dev was the first to tell (test of 2026-12-14, J33). Read from the SQL, as
 * drizzle-kit 1.0 RC writes it or as a person writes it by hand (bare names, `ONLY`, several
 * actions in one `ALTER TABLE`); what it cannot read is said as hand-written SQL, never skipped.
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
  /** Rows removed with the table kept: TRUNCATE, DELETE FROM. */
  "rows_deleted",
  /** A statement the tool does not read, written by hand: DO, EXECUTE, a function called. */
  "hand_written",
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

/**
 * A name as Postgres reads it: between quotes as it is, or bare, which it folds to lower case.
 * drizzle-kit always quotes; a person writing a migration does not.
 */
const NAME_PART = String.raw`"(?:[^"]|"")+"|[A-Za-z_][\w$]*`;
const NAME = String.raw`(${NAME_PART})`;
/** A table, its schema before it when it is not `public`. */
const TABLE = String.raw`(?:(?:${NAME_PART})\s*\.\s*)?${NAME}`;
/** The words Postgres lets a statement carry before the table it names. */
const IF_EXISTS = String.raw`(?:IF\s+EXISTS\s+)?`;

/** The name a match holds, as the database knows it. */
const nameOf = (raw: string) =>
  raw.startsWith('"') ? unquote(raw.slice(1, -1)) : raw.toLowerCase();

const ADD_COLUMN = new RegExp(
  String.raw`^ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?${NAME}(.*)$`,
  "is",
);
/** What `ADD` may start that is not a column: read before ADD_COLUMN, which would take it for one. */
const ADD_OTHER = /^ADD\s+(?:CONSTRAINT|PRIMARY|FOREIGN|UNIQUE|CHECK|EXCLUDE)\b/i;
const ALTER_COLUMN = new RegExp(
  String.raw`^ALTER\s+(?:COLUMN\s+)?${NAME}\s+(?:SET\s+(NOT\s+NULL)|(?:SET\s+DATA\s+)?(TYPE))\b`,
  "i",
);
const DROP_COLUMN = new RegExp(
  String.raw`^DROP\s+(?:COLUMN\s+)?${IF_EXISTS}(?!CONSTRAINT\b)${NAME}`,
  "i",
);
/**
 * A whole schema: its tables go with it when CASCADE says so, and a push from Git can bring it
 * (a `schema.ts` that stops exporting the workflow tables writes `DROP SCHEMA "wf"`). The name
 * of the schema stands in the `table` of the warning.
 */
const DROP_SCHEMA = new RegExp(String.raw`^DROP\s+SCHEMA\s+${IF_EXISTS}${NAME}`, "i");
const DROP_TABLE = new RegExp(String.raw`^DROP\s+TABLE\s+${IF_EXISTS}(.+)$`, "is");
/** A check or a unique constraint added to a table already there: its rows may break it (J23). */
const ADD_CHECK = new RegExp(String.raw`^ADD\s+CONSTRAINT\s+${NAME}\s+CHECK\b`, "i");
const ADD_UNIQUE = new RegExp(
  String.raw`^ADD\s+CONSTRAINT\s+${NAME}\s+UNIQUE(\s+NULLS\s+NOT\s+DISTINCT)?\s*\(\s*${NAME}\s*\)`,
  "i",
);
/** `ALTER TABLE`, its actions apart: one statement may hold several, with commas between. */
const ALTER_TABLE = new RegExp(
  String.raw`^ALTER\s+TABLE\s+${IF_EXISTS}(?:ONLY\s+)?${TABLE}\s+(.+?)\s*\*?$`,
  "is",
);
/** What an action of `ALTER TABLE` does that touches no row: nothing to say of it. */
const HARMLESS_ACTION =
  /^(?:ADD\s+(?:CONSTRAINT|PRIMARY|FOREIGN|EXCLUDE)\b|DROP\s+CONSTRAINT\b|RENAME\b|OWNER\s+TO\b|(?:ENABLE|DISABLE|FORCE|NO\s+FORCE)\s+ROW\b|VALIDATE\s+CONSTRAINT\b|ALTER\s+(?:COLUMN\s+)?\S+\s+(?:DROP\s+(?:NOT\s+NULL|DEFAULT|IDENTITY|EXPRESSION)|SET\s+(?:DEFAULT|STATISTICS|STORAGE|COMPRESSION)|ADD\s+GENERATED)\b)/i;

/**
 * Rows the migration rewrites: a value given to those that have none, a foreign key's orphans
 * emptied (the page that fixes a refused migration writes them, ADR 0087). Staging and
 * Production run it on their own rows, which may differ.
 */
const UPDATE_ROWS = new RegExp(String.raw`^UPDATE\s+(?:ONLY\s+)?${TABLE}\s+SET\s+${NAME}\s*=`, "i");
/** Rows removed with the table kept: no way back either. */
const DELETE_ROWS = new RegExp(String.raw`^DELETE\s+FROM\s+(?:ONLY\s+)?${TABLE}`, "i");
const TRUNCATE_ROWS = /^TRUNCATE\s+(?:TABLE\s+)?(.+)$/is;

/**
 * What a statement may be without being read: it makes things, or moves no row. A statement
 * outside it and outside what is read above (`DO`, `EXECUTE`, a function called, a `WITH`) may do
 * anything, and is shown as one the person who wrote it should read again (hand-written SQL). A
 * `SELECT` with no parenthesis calls no function and writes nothing.
 */
const UNREAD_OK =
  /^(?:SELECT\b[^(]*$|CREATE\s|INSERT\s+INTO\s|COMMENT\s+ON\s|GRANT\s|REVOKE\s|ALTER\s+(?:TYPE|SEQUENCE|VIEW|MATERIALIZED\s+VIEW|POLICY|INDEX|EXTENSION)\s|DROP\s+(?:INDEX|TYPE|SEQUENCE|VIEW|MATERIALIZED\s+VIEW|POLICY|TRIGGER|EXTENSION)\s)/i;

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

/**
 * The text cut where `separator` falls outside quotes, dollar quotes and parentheses: a `DO $$ …;
 * … $$` body, a string with a semicolon in it, or a `numeric(10, 2)` is never cut.
 */
function splitOutside(text: string, separator: string) {
  const parts: string[] = [];
  let from = 0;
  let depth = 0;
  for (let at = 0; at < text.length; at++) {
    const char = text[at]!;
    if (char === "'" || char === '"') {
      const end = text.indexOf(char, at + 1);
      at = end === -1 ? text.length : end;
    } else if (char === "$") {
      const tag = /^\$[A-Za-z_]*\$/.exec(text.slice(at))?.[0];
      if (tag) {
        const end = text.indexOf(tag, at + tag.length);
        at = end === -1 ? text.length : end + tag.length - 1;
      }
    } else if (char === "(") depth++;
    else if (char === ")") depth--;
    else if (char === separator && depth <= 0) {
      parts.push(text.slice(from, at));
      from = at + 1;
    }
  }
  parts.push(text.slice(from));
  return parts.map((part) => part.trim()).filter((part) => part !== "");
}

/**
 * The text without its comments, `-- to the end of the line` and `/* … *\/`, read outside quotes and
 * dollar quotes: a comment may hold an apostrophe, and a comment inside a statement may cut a name
 * (`wf/**\/.runs`), which a reader of the statement must see whole. A comment becomes a space.
 */
function withoutComments(text: string) {
  let out = "";
  for (let at = 0; at < text.length;) {
    const char = text[at]!;
    const quoted =
      char === "'" || char === '"' ? char : /^\$[A-Za-z_]*\$/.exec(text.slice(at))?.[0];
    if (quoted !== undefined) {
      const end = text.indexOf(quoted, at + quoted.length);
      const next = end === -1 ? text.length : end + quoted.length;
      out += text.slice(at, next);
      at = next;
    } else if (text.startsWith("--", at)) {
      const end = text.indexOf("\n", at);
      at = end === -1 ? text.length : end;
      out += " ";
    } else if (text.startsWith("/*", at)) {
      const end = text.indexOf("*/", at + 2);
      at = end === -1 ? text.length : end + 2;
      out += " ";
    } else {
      out += char;
      at++;
    }
  }
  return out;
}

/** The statements of a migration, without its comments: drizzle-kit breaks between two. */
function statementsOf(sql: string) {
  return sql.split(BREAKPOINT).flatMap((part) => splitOutside(withoutComments(part), ";"));
}

/** A statement to read, its `ALTER TABLE` taken apart: the table, and each action. */
interface Alteration {
  table: string;
  actions: string[];
}

function alteration(statement: string): Alteration | undefined {
  const altered = ALTER_TABLE.exec(statement);
  if (!altered) return undefined;
  return { table: nameOf(altered[1]!), actions: splitOutside(altered[2]!, ",") };
}

/** The tables a list names, `a, "b"."c"`: the last name of each. */
function tablesOf(list: string) {
  return splitOutside(
    list.replace(/\b(?:CASCADE|RESTRICT|RESTART\s+IDENTITY|CONTINUE\s+IDENTITY)\b/gi, ""),
    ",",
  )
    .map((item) =>
      new RegExp(String.raw`^${TABLE}\s*\*?$`, "is").exec(item.trim().replace(/^ONLY\s+/i, "")),
    )
    .flatMap((found) => (found ? [nameOf(found[1]!)] : []));
}

/** What one action of `ALTER TABLE` may do to the rows there, if anything. */
function actionWarning(
  action: string,
  table: string,
  path: string,
  empty: ReadonlySet<string>,
): MigrationWarning | undefined | "unread" {
  const check = ADD_CHECK.exec(action);
  if (check) return { kind: "add_check", path, table, constraint: nameOf(check[1]!) };
  const unique = ADD_UNIQUE.exec(action);
  // A column the migration adds without a value holds nulls only, which are never two the same,
  // unless NULLS NOT DISTINCT says they are.
  if (unique) {
    const column = nameOf(unique[3]!);
    return unique[2] || !empty.has(JSON.stringify([table, column]))
      ? { kind: "add_unique", path, table, column, constraint: nameOf(unique[1]!) }
      : undefined;
  }
  if (ADD_OTHER.test(action)) return undefined;
  const added = ADD_COLUMN.exec(action);
  if (added) {
    return needsValues(added[2]!)
      ? { kind: "not_null_without_default", path, table, column: nameOf(added[1]!) }
      : undefined;
  }
  const altered = ALTER_COLUMN.exec(action);
  if (altered) {
    const kind = altered[2] ? "set_not_null" : "type_change";
    return { kind, path, table, column: nameOf(altered[1]!) };
  }
  if (HARMLESS_ACTION.test(action)) return undefined;
  const dropped = DROP_COLUMN.exec(action);
  if (dropped) return { kind: "drop_column", path, table, column: nameOf(dropped[1]!) };
  return "unread";
}

/** What one statement may do to the rows there, if anything: none, or several. */
function warningsOf(
  statement: string,
  path: string,
  empty: ReadonlySet<string>,
): MigrationWarning[] {
  const altered = alteration(statement);
  if (altered) {
    return altered.actions.flatMap((action) => {
      const warning = actionWarning(action, altered.table, path, empty);
      if (warning === "unread") return [handWritten(statement, path)];
      return warning ? [warning] : [];
    });
  }
  const gone = DROP_TABLE.exec(statement);
  if (gone) return tablesOf(gone[1]!).map((table) => ({ kind: "drop_table", path, table }));
  const schema = DROP_SCHEMA.exec(statement);
  if (schema) return [{ kind: "drop_schema", path, table: nameOf(schema[1]!) }];
  const emptied = TRUNCATE_ROWS.exec(statement);
  if (emptied) return tablesOf(emptied[1]!).map((table) => ({ kind: "rows_deleted", path, table }));
  const deleted = DELETE_ROWS.exec(statement);
  if (deleted) return [{ kind: "rows_deleted", path, table: nameOf(deleted[1]!) }];
  const rewritten = UPDATE_ROWS.exec(statement);
  if (rewritten) {
    return [
      { kind: "rows_rewritten", path, table: nameOf(rewritten[1]!), column: nameOf(rewritten[2]!) },
    ];
  }
  return UNREAD_OK.test(statement) ? [] : [handWritten(statement, path)];
}

/**
 * A statement this file does not read. The `table` of the warning holds its first word, which the
 * list shows before the text: `DO`, `EXECUTE`, `UPDATE`.
 */
function handWritten(statement: string, path: string): MigrationWarning {
  return { kind: "hand_written", path, table: /^\S+/.exec(statement)?.[0]?.toUpperCase() ?? "SQL" };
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
    statements.flatMap((statement) =>
      (alteration(statement)?.actions ?? []).flatMap((action) => {
        const column = ADD_COLUMN.exec(action);
        const table = alteration(statement)!.table;
        return column && !ADD_OTHER.test(action) && !FILLED.test(column[2]!)
          ? [JSON.stringify([table, nameOf(column[1]!)])]
          : [];
      }),
    ),
  );
  for (const statement of statements) {
    for (const warning of warningsOf(statement, path, empty)) {
      const key = JSON.stringify([warning.kind, warning.table, warning.column, warning.constraint]);
      if (!warnings.has(key)) warnings.set(key, warning);
    }
  }
  return [...warnings.values()];
}

/**
 * What takes the workflow engine away or empties it: a schema or a table of `wf` dropped, its
 * rows removed, its schema moved. Read anywhere in a statement, a `DO` block or an `EXECUTE`
 * string included, since a person who writes SQL by hand may write it any way.
 */
const ENGINE_VERB =
  /\b(?:DROP\s+(?:SCHEMA|TABLE)|TRUNCATE|DELETE\s+FROM|ALTER\s+SCHEMA|SET\s+SCHEMA|RENAME\s+TO)\b|\bsearch_path\b/i;
const ENGINE_NAME =
  /(?<![\w$])"?wf"?\s*\.|\bSCHEMA\s+(?:IF\s+EXISTS\s+)?"?wf"?(?![\w$])|\bsearch_path\b[^;]*(?<![\w$])"?wf"?(?![\w$])/i;

/**
 * The statements of a migration the tool wrote that remove the workflow engine (its runs, its
 * registry, its events). A `schema.ts` that stops exporting `@repo/workflow/tables` makes
 * drizzle-kit write them, whoever changed it: a push from Git, a merge, a file taken away. The
 * tool never commits those of its own accord (the owner's decision of 2026-12-23): a person who
 * means to remove the engine writes that migration with drizzle-kit on their machine and commits
 * it with the schema, so that the tool has nothing left to write.
 */
export function engineDrops(sql: string) {
  return statementsOf(sql).filter(
    (statement) => ENGINE_VERB.test(statement) && ENGINE_NAME.test(statement),
  );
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
  rows_deleted: (table) => `rows removed from "${table}", and no way to get them back`,
  hand_written: () => "SQL the tool does not read: it may change or lose rows, read it again",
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
