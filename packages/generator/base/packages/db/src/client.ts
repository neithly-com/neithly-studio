import { DrizzleQueryError, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";

import { relations } from "./relations";

/** Where a pool reports a connection that Postgres closed; Nest's Logger is one. */
export interface PoolLogger {
  warn(context: object, message: string): void;
}

/** A pool for a use of its own, beside that of the app. */
export interface PoolOptions {
  /** Its connections: ten by default. */
  max?: number;
  /** Postgres stops a statement after this long. */
  statementTimeoutMs?: number;
  /** Every transaction is read only: a write fails. */
  readOnly?: boolean;
}

/**
 * The URL with the settings of the pool in its query. pg reads the parameters of the URL over
 * those given beside it, so a URL that carries `options` (a hosted Postgres adds some) or
 * `statement_timeout` would otherwise drop the read-only guard or the timeout without a word.
 */
function urlWith(url: string, { statementTimeoutMs, readOnly }: PoolOptions) {
  if (statementTimeoutMs === undefined && !readOnly) {
    return url;
  }
  const target = new URL(url);
  if (statementTimeoutMs !== undefined) {
    target.searchParams.set("statement_timeout", String(statementTimeoutMs));
  }
  if (readOnly) {
    const given = target.searchParams.get("options");
    target.searchParams.set(
      "options",
      [given, "-c default_transaction_read_only=on"].filter(Boolean).join(" "),
    );
  }
  return target.toString();
}

export function createDb(url: string, logger?: PoolLogger, options: PoolOptions = {}) {
  // A query fails within seconds when no connection comes: a server that never answers (the
  // system would give up after two minutes on Linux), or a pool whose ten stay busy.
  const db = drizzle({
    connection: {
      connectionString: urlWith(url, options),
      connectionTimeoutMillis: 5000,
      ...(options.max !== undefined && { max: options.max }),
    },
    relations,
  });
  // Postgres closing an idle connection (a restart): without a listener, the process stops.
  db.$client.on("error", (error) => {
    logger?.warn({ err: error }, "Postgres closed a connection of the pool");
  });
  failAsQueries(db.$client);
  return db;
}

/**
 * A transaction takes its connection before any statement: when none comes, pg throws its error
 * bare, where every statement's is a `DrizzleQueryError`. Made one of them, the API answers both
 * the same way. `pool.query` connects with a callback, and is left alone.
 */
function failAsQueries(pool: { connect: unknown }) {
  const connect = (pool.connect as (callback?: unknown) => Promise<unknown>).bind(pool);
  pool.connect = (callback?: unknown) =>
    callback
      ? connect(callback)
      : connect().catch((error: unknown) => {
          throw new DrizzleQueryError("connect", [], error as Error);
        });
}

export type Db = ReturnType<typeof createDb>;

/** Fails when the database cannot be reached: for health checks. */
export async function pingDb(db: Db) {
  await db.execute(sql`select 1`);
}
