import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDb } from "./client";
import { dbEnv } from "./env";
import { loadSeed, TablesNotEmpty } from "./load-seed";

const db = createDb(dbEnv().DATABASE_URL);
const name = `seed_probe_${process.pid}`;
const table = sql.identifier(name);

beforeAll(async () => {
  await db.execute(sql`create table ${table} (content text not null)`);
  await db.execute(sql`insert into ${table} (content) values ('an order')`);
});

afterAll(async () => {
  await db.execute(sql`drop table if exists ${table}`);
  await db.$client.end();
});

describe("loadSeed", () => {
  it("writes nothing over the rows there, and names their table", async () => {
    const loading = loadSeed(db);

    await expect(loading).rejects.toThrow(TablesNotEmpty);
    await expect(loading).rejects.toThrow(name);
    const { rows } = await db.execute<{ content: string }>(sql`select content from ${table}`);
    expect(rows).toEqual([{ content: "an order" }]);
  });
});
