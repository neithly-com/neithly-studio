import type pg from "pg";

import type { Migration } from "#src/migrations/migration-replay";

// Which columns of the tables of Dev would refuse the migrations it has not applied yet (ADR 0087).
// The deploy of Dev applies them in one transaction on the rows that are there, and the first
// column it refuses stops it: a person then fixes one, deploys, and meets the next. The trial
// runs them the same way, in a transaction that is always rolled back, with a savepoint before
// each statement, so that every column that blocks is found at once and nothing is kept.

/** What drizzle-kit puts between two statements, and drizzle splits on. */
const BREAKPOINT = "--> statement-breakpoint";

/** How long a statement may wait for a lock, in milliseconds: Dev is in use, not to be held. */
const LOCK_WAIT_MS = 3_000;

/** The longest the whole trial may take, in milliseconds. */
const TRIAL_MS = 30_000;

/** The longest message given: Postgres may quote a value of a row. */
const MESSAGE = 300;

/** Why a column is refused, as `@repo/schemas` names it for the API and the console. */
export type BlockerKind = "required" | "reference" | "type";

/** A column, or a constraint over one, that Dev would refuse. */
export type Blocker =
  | {
      kind: BlockerKind;
      /** The file of the migration that asks for it, from the root of the repository. */
      migration: string;
      table: string;
      column: string;
      /** The type of the column in Postgres: `text`, `integer`, `timestamp with time zone`… */
      type: string;
      /** The values of the type, when it is a list of values. */
      choices?: string[];
      /**
       * A required column that a later statement of the migrations makes a foreign key: no value
       * written for every row can point at a row, so only making it optional or undoing settles it.
       */
      references?: true;
      /** The rows of the table, and how many of them the column refuses. */
      tableRows: number;
      rows: number;
    }
  /** Refused for a reason none of the fixes settles: it says what Postgres said. */
  | { kind: "other"; migration: string; table: string | null; message: string };

/** Why a trial told nothing. */
export type Untried =
  /** Written by hand: what it does is not ours to guess. */
  | "hand_written"
  /** A statement that cannot run in a transaction that is rolled back. */
  | "outside_transaction"
  /** Dev holds a lock, or the trial took too long: a later one may tell. */
  | "busy"
  | "too_long";

export type Trial =
  /** Nothing is waiting for Dev: it has applied them all. */
  | { state: "none" }
  | { state: "passed" }
  | { state: "blocked"; blockers: Blocker[] }
  | { state: "untried"; reason: Untried; migration: string };

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
const NAME = String.raw`"((?:[^"]|"")+)"`;
const TABLE = String.raw`(?:"(?:[^"]|"")+"\.)?${NAME}`;

const ADD_COLUMN = new RegExp(String.raw`^\s*ALTER TABLE ${TABLE} ADD COLUMN ${NAME} (.*)$`, "is");
const SET_NOT_NULL = new RegExp(
  String.raw`^\s*ALTER TABLE ${TABLE} ALTER COLUMN ${NAME} SET NOT NULL`,
  "i",
);
const CHANGE_TYPE = new RegExp(
  String.raw`^\s*ALTER TABLE ${TABLE} ALTER COLUMN ${NAME} SET DATA TYPE ([^;]+?)(?: USING .*)?$`,
  "is",
);
const FOREIGN_KEY = new RegExp(
  String.raw`^\s*ALTER TABLE ${TABLE} ADD CONSTRAINT ${NAME} FOREIGN KEY \(${NAME}\) REFERENCES (?:"((?:[^"]|"")+)"\.)?${NAME} ?\(${NAME}\)`,
  "i",
);

/** drizzle-kit says so on a migration it wrote empty for a person to fill in. */
const CUSTOM = /Custom SQL migration file/i;
/** What Postgres refuses inside a transaction, or that a rolled back one would not undo. */
const OUTSIDE =
  /\bCONCURRENTLY\b|^\s*(?:VACUUM|REINDEX\s+DATABASE|CREATE\s+DATABASE|DROP\s+DATABASE)\b/im;

/** Postgres undid the statement for its time or a lock: no fault of the migration. */
const BUSY = "55P03";
const STOPPED = new Set(["57014", "25P03", "57P01"]);
/** A statement that failed for want of what an earlier one, refused, was to make. */
const FOLLOWING = new Set(["42703", "42P01", "42704", "42P07", "42710"]);

const unquote = (name: string) => name.replaceAll('""', '"');

/** The type a column added is given, up to the words that follow it. */
function typeOf(rest: string) {
  const end =
    /\s+(?:NOT NULL|NULL|DEFAULT|PRIMARY KEY|UNIQUE|REFERENCES|CHECK|GENERATED|COLLATE)\b/i;
  return rest.split(end)[0]!.trim().replace(/;$/, "").replaceAll('"', "");
}

interface Found {
  kind: BlockerKind;
  table: string;
  column: string;
  type: string | null;
  /** Counts the rows the column refuses, in the table as the statement left it. */
  refused: string;
  /** Whether each non-null value is refused, as a type that cannot be cast is. */
  castable?: string;
}

/** What a statement that failed asks for, from its text and what Postgres said of it. */
function foundIn(statement: string, error: pg.DatabaseError): Found | null {
  const added = ADD_COLUMN.exec(statement);
  if (error.code === "23502" && added) {
    const [table, column] = [unquote(added[1]!), unquote(added[2]!)];
    return { kind: "required", table, column, type: typeOf(added[3]!), refused: "true" };
  }
  const required = SET_NOT_NULL.exec(statement);
  if (error.code === "23502" && required) {
    const [table, column] = [unquote(required[1]!), unquote(required[2]!)];
    return { kind: "required", table, column, type: null, refused: `${quote(column)} IS NULL` };
  }
  const key = FOREIGN_KEY.exec(statement);
  if (error.code === "23503" && key) {
    const [table, column] = [unquote(key[1]!), unquote(key[3]!)];
    const target = `${key[4] ? `${quote(unquote(key[4]))}.` : ""}${quote(unquote(key[5]!))}`;
    return {
      kind: "reference",
      table,
      column,
      type: null,
      refused: `${quote(column)} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${target} AS target WHERE target.${quote(unquote(key[6]!))} = ${quote(table)}.${quote(column)})`,
    };
  }
  const change = CHANGE_TYPE.exec(statement);
  if (change) {
    const [table, column] = [unquote(change[1]!), unquote(change[2]!)];
    // No cast Postgres makes by itself: every value is refused, whatever it holds.
    const every = error.code === "42804";
    return {
      kind: "type",
      table,
      column,
      type: change[3]!.trim().replaceAll('"', ""),
      refused: every ? `${quote(column)} IS NOT NULL` : "false",
      ...(every ? {} : { castable: change[3]!.trim() }),
    };
  }
  return null;
}

async function count(client: pg.Client, table: string, where: string) {
  const { rows } = await client.query<{ n: string }>(
    `SELECT count(*) AS n FROM ${quote(table)} WHERE ${where}`,
  );
  return Number(rows[0]!.n);
}

/** The type of a column as Postgres holds it, and its values when it is a list. */
async function describe(client: pg.Client, table: string, column: string, added: string | null) {
  const { rows } = await client.query<{ type: string; enum: string | null }>(
    `SELECT format_type(a.atttypid, a.atttypmod) AS type,
            (SELECT t.typname FROM pg_type t WHERE t.oid = a.atttypid AND t.typtype = 'e') AS enum
       FROM pg_attribute a
      WHERE a.attrelid = to_regclass($1) AND a.attname = $2 AND NOT a.attisdropped`,
    [quote(table), column],
  );
  // A column the statement was to add is not there once it is undone: its type is as written.
  const row =
    rows[0] ??
    (added
      ? (
          await client.query<{ type: string; enum: string | null }>(
            `SELECT $1::text AS type, (SELECT typname FROM pg_type WHERE typname = $1 AND typtype = 'e' LIMIT 1) AS enum`,
            [added],
          )
        ).rows[0]
      : undefined);
  if (!row) return null;
  if (!row.enum) return { type: row.type };
  const { rows: labels } = await client.query<{ label: string }>(
    `SELECT e.enumlabel AS label FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = $1 ORDER BY e.enumsortorder`,
    [row.enum],
  );
  return { type: row.type, choices: labels.map((one) => one.label) };
}

/** How many values of a column Postgres cannot read as the type it is to have. */
async function unreadable(client: pg.Client, table: string, column: string, type: string) {
  // Each cast in its own block: the first that fails would end a plain query.
  await client.query(`CREATE OR REPLACE FUNCTION pg_temp.readable(value text) RETURNS boolean
    LANGUAGE plpgsql AS $f$ BEGIN PERFORM value::${type}; RETURN true; EXCEPTION WHEN others THEN RETURN false; END $f$`);
  return count(
    client,
    table,
    `${quote(column)} IS NOT NULL AND NOT pg_temp.readable(${quote(column)}::text)`,
  );
}

/** The statements of the migrations, each with the file it comes from. */
const statementsOf = (migrations: Migration[]) =>
  migrations.flatMap((migration) =>
    (migration.sql ?? "")
      .split(BREAKPOINT)
      .map((statement) => statement.trim().replace(/;$/, ""))
      .filter((statement) => statement !== "")
      .map((statement) => ({ migration: migration.path, statement })),
  );

/**
 * Tries the migrations of `pending`, in the order of their names, on the database of `client`
 * as a deploy would, then undoes all of it. A migration written by hand, or that holds a statement
 * a transaction cannot hold, is not tried: nothing of it runs (`untried`).
 */
export async function tryMigrations(client: pg.Client, pending: Migration[]): Promise<Trial> {
  if (pending.length === 0) return { state: "none" };
  const ordered = pending.toSorted((a, b) => a.path.localeCompare(b.path));
  for (const migration of ordered) {
    const sql = migration.sql;
    if (sql === null)
      return { state: "untried", reason: "hand_written", migration: migration.path };
    if (CUSTOM.test(sql)) {
      return { state: "untried", reason: "hand_written", migration: migration.path };
    }
    if (OUTSIDE.test(sql)) {
      return { state: "untried", reason: "outside_transaction", migration: migration.path };
    }
  }
  const deadline = Date.now() + TRIAL_MS;
  const blockers: Blocker[] = [];
  await client.query("BEGIN");
  try {
    await client.query(`SET LOCAL lock_timeout = ${LOCK_WAIT_MS}`);
    let place = 0;
    for (const { migration, statement } of statementsOf(ordered)) {
      const left = deadline - Date.now();
      if (left <= 0) return { state: "untried", reason: "too_long", migration };
      await client.query(`SET LOCAL statement_timeout = ${Math.ceil(left)}`);
      const savepoint = `trial_${place++}`;
      await client.query(`SAVEPOINT ${savepoint}`);
      try {
        await client.query(statement);
      } catch (thrown) {
        const error = thrown as pg.DatabaseError;
        if (error.code === BUSY) return { state: "untried", reason: "busy", migration };
        if (STOPPED.has(error.code ?? ""))
          return { state: "untried", reason: "too_long", migration };
        await client.query(`ROLLBACK TO ${savepoint}`);
        const found = foundIn(statement, error);
        if (found) {
          const known = await describe(client, found.table, found.column, found.type);
          const [tableRows, rows] = await Promise.all([
            count(client, found.table, "true"),
            found.castable
              ? unreadable(client, found.table, found.column, found.castable)
              : count(client, found.table, found.refused),
          ]);
          // Its key is added by a later statement, which fails for want of the column: not seen.
          const keyed =
            found.kind === "required" &&
            statementsOf(ordered).some(({ statement: other }) => {
              const key = FOREIGN_KEY.exec(other);
              return (
                key !== null &&
                unquote(key[1]!) === found.table &&
                unquote(key[3]!) === found.column
              );
            });
          blockers.push({
            kind: found.kind,
            migration,
            table: found.table,
            column: found.column,
            type: found.type ?? known?.type ?? "text",
            ...(known?.choices ? { choices: known.choices } : {}),
            ...(keyed ? { references: true as const } : {}),
            tableRows,
            rows,
          });
        } else if (!FOLLOWING.has(error.code ?? "") || blockers.length === 0) {
          // What an earlier refusal left undone makes later statements fail: only the first counts.
          blockers.push({
            kind: "other",
            migration,
            table: error.table ?? null,
            message: error.message.slice(0, MESSAGE),
          });
        }
      }
    }
  } finally {
    await client.query("ROLLBACK").catch(() => {
      // The connection is gone: Postgres undid the transaction with it.
    });
  }
  return blockers.length === 0 ? { state: "passed" } : { state: "blocked", blockers };
}
