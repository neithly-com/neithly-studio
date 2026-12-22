import { type SQL, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";

import { createDb } from "./client";
import { dbEnv } from "./env";
import { resetDatabase } from "./reset";
import type { SeedDb } from "./seed";

const db = createDb(dbEnv().DATABASE_URL);
// A table of the project, as the migrations make them: by the read-write role, in public.
const name = `reset_probe_${process.pid}`;
const table = sql.identifier(name);
// piece:engine
const event = `reset-probe.${process.pid}`;
// end piece:engine

/** Undoes the test: the other tests share the database, and must find their rows. */
class Rollback extends Error {}

const count = async (tx: SeedDb, query: SQL) => {
  const { rows } = await tx.execute<{ count: number }>(query);
  return Number(rows[0]?.count);
};

/** The test ends by undoing itself: any other error is said with what Postgres answered. */
async function expectRollback(reset: Promise<unknown>) {
  const error = await reset.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  const { message } = (error as { cause?: { message?: string } } | undefined)?.cause ?? {};
  expect(error, message).toBeInstanceOf(Rollback);
}

beforeAll(async () => {
  await db.execute(sql`create table ${table} (content text not null)`);
});

afterAll(async () => {
  await db.execute(sql`drop table if exists ${table}`);
  await db.$client.end();
});

describe("« Réinitialiser la base » of the test mode", () => {
  it("empties the tables of the project and the emissions, and keeps what the code declares", async () => {
    const reset = db.transaction(async (tx) => {
      await tx.execute(sql`insert into ${table} (content) values ('an order')`);
      // piece:engine
      await tx.execute(
        sql`insert into wf.events (name, source, payload_schema) values (${event}, 'custom', '{}'::jsonb)`,
      );
      await tx.execute(
        sql`insert into wf.event_occurrences (event_id, payload) select id, '{}'::jsonb from wf.events where name = ${event}`,
      );
      await tx.execute(
        sql`insert into wf.idempotency_keys (slug, key, request_hash, state, holder, expires_at) values (${name}, 'k-1', 'h', 'done', gen_random_uuid(), now() + interval '1 day')`,
      );
      // end piece:engine

      await resetDatabase(tx);

      expect(await count(tx, sql`select count(*) from ${table}`)).toBe(0);
      // piece:engine
      expect(await count(tx, sql`select count(*) from wf.event_occurrences`)).toBe(0);
      expect(await count(tx, sql`select count(*) from wf.runs`)).toBe(0);
      expect(await count(tx, sql`select count(*) from wf.idempotency_keys`)).toBe(0);
      // What the code declares stays: the engine of each app synced it at its start.
      expect(await count(tx, sql`select count(*) from wf.events where name = ${event}`)).toBe(1);
      // end piece:engine
      throw new Rollback();
    });
    await expectRollback(reset);
  });

  // Other tests share the database: theirs dropped under a reset made it fail (CI, 2026-12-22).
  it("passes over a table dropped while it empties them", async () => {
    const dropped = sql.identifier(`${name}_dropped`);
    await db.execute(sql`create table ${dropped} (content text)`);
    onTestFinished(async () => {
      await db.execute(sql`drop table if exists ${dropped}`);
    });
    const { rows } = await db.execute<{ oid: number }>(
      sql`select ${`${name}_dropped`}::regclass::oid as oid`,
    );
    const waiting = sql`select count(*) from pg_locks where not granted and relation = ${rows[0]!.oid}`;
    let reset: Promise<void> | undefined;
    await db.transaction(async (drop) => {
      await drop.execute(sql`drop table ${dropped}`);
      // Lists the table, its drop not committed yet, and waits for it at the truncate.
      reset = db.transaction(async (tx) => {
        await resetDatabase(tx);
        throw new Rollback();
      });
      reset.catch(() => {});
      await expect.poll(() => count(db, waiting)).toBeGreaterThan(0);
    });
    await expectRollback(reset!);
  });

  // A deadlock cannot be provoked on demand: a database that answers one stands for it.
  it.each([
    { code: "40P01", tried: 5 },
    { code: "23505", tried: 1 },
  ])("gives up on the error $code after $tried tries", async ({ code, tried }) => {
    const failure = Object.assign(new Error("query failed"), { cause: { code } });
    const transaction = vi.fn(() => Promise.reject(failure));

    await expect(resetDatabase({ transaction } as unknown as SeedDb)).rejects.toBe(failure);
    expect(transaction).toHaveBeenCalledTimes(tried);
  });
});
