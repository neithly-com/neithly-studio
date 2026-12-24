import type { INestApplication } from "@nestjs/common";
import type { Db } from "@repo/db";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { indexServes, readsOf, simulatedCost, withCost } from "#src/admin/simulation/cost";
import { DB } from "#src/database";
import { startApp } from "#src/testing";

const node = (type: string, plans: unknown[] = []) => ({ "Node Type": type, Plans: plans });
const plan = (root: unknown) => [{ Plan: root }];

describe("reading a plan", () => {
  it("tells an index from a read of the whole table, in a nested plan too", () => {
    expect(readsOf(plan(node("Index Scan")))).toBe("index");
    expect(readsOf(plan(node("Index Only Scan")))).toBe("index");
    expect(
      readsOf(plan(node("Aggregate", [node("Bitmap Heap Scan", [node("Bitmap Index Scan")])]))),
    ).toBe("index");
    expect(readsOf(plan(node("Aggregate", [node("Seq Scan")])))).toBe("table");
    expect(readsOf(plan(node("Result")))).toBe("none");
    expect(readsOf("not a plan")).toBe("none");
  });

  it("gives back numbers and a closed word only", () => {
    expect(simulatedCost.safeParse({ index: "used", ms: 0.4 }).success).toBe(true);
    expect(simulatedCost.safeParse({ index: "used", ms: 0.4, sql: "select 1" }).success).toBe(
      false,
    );
    expect(simulatedCost.safeParse({ index: "maybe", ms: 1 }).success).toBe(false);
  });
});

describe("whether an index serves a count", () => {
  let app: INestApplication;
  let db: Db;

  beforeAll(async () => {
    app = await startApp();
    db = app.get<Db>(DB);
    await db.execute(sql`drop table if exists cost_probe`);
    await db.execute(sql`create table cost_probe (id int primary key, group_id int, note text)`);
    // A handful of rows: Postgres reads such a table whole even when an index could serve.
    await db.execute(
      sql`insert into cost_probe select n, n % 3, 'x' from generate_series(1, 5) as n`,
    );
    await db.execute(sql`create index cost_probe_group on cost_probe (group_id)`);
  });

  afterAll(async () => {
    await db?.execute(sql`drop table if exists cost_probe`);
    await app?.close();
  });

  it("says an index serves a filter on an indexed column, even on a table of a few rows", async () => {
    const query = sql`select count(*) from cost_probe where group_id = ${1}`;
    expect(await indexServes(db, query)).toBe("used");
  });

  it("says none for a filter on a column no index covers, and keeps nothing it set", async () => {
    const query = sql`select count(*) from cost_probe where note = ${"x"}`;
    expect(await indexServes(db, query)).toBe("none");
    // `set local` ended with the transaction: the next plan is the planner's own again.
    const { rows } = await db.execute<{ enable_seqscan: string }>(sql`show enable_seqscan`);
    expect(rows[0]?.enable_seqscan).toBe("on");
  });

  it("says unknown when the query cannot be planned, and runs nothing", async () => {
    expect(await indexServes(db, sql`select count(*) from a_table_that_is_not_there`)).toBe(
      "unknown",
    );
    const before = await db.execute<{ n: number }>(sql`select count(*)::int as n from cost_probe`);
    await indexServes(db, sql`delete from cost_probe`);
    const after = await db.execute<{ n: number }>(sql`select count(*)::int as n from cost_probe`);
    expect(after.rows[0]?.n).toBe(before.rows[0]?.n);
  });

  it("gives the count back with its cost", async () => {
    const query = sql`select count(*)::int as n from cost_probe where group_id = ${1}`;
    const { value, cost } = await withCost(
      db,
      query,
      async () => (await db.execute<{ n: number }>(query)).rows,
    );
    expect(value).toEqual([{ n: 2 }]);
    expect(cost.index).toBe("used");
    expect(cost.ms).toBeGreaterThanOrEqual(0);
  });
});
