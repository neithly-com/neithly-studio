import type { INestApplication } from "@nestjs/common";
import type { Db } from "@repo/db";
import { sql } from "drizzle-orm";
import { snakeCase, text } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ADMIN_DB, ADMIN_WRITE_DB } from "#src/admin/admin.module";
import { createData, tablesOf } from "#src/admin/data/data";
import { DATA } from "#src/admin/data/data.controller";
import { DB } from "#src/database";
import { ADMIN_TEST_KEY, asAdmin, startApp } from "#src/testing";

// A table of this test only, made and dropped here, with no key so that the rows come and go.
const lines = snakeCase.table("admin_dup_lines", { line: text(), kind: text() });

describe("the filter duplicate of the data of the admin API (revision 29)", () => {
  let app: INestApplication;

  const rowsOf = (filter: unknown) =>
    asAdmin(
      app,
      "get",
      `/admin/v1/tables/admin_dup_lines/rows?${new URLSearchParams({ filter: JSON.stringify(filter) }).toString()}`,
    );
  const duplicates = async (value?: unknown, column = "line") =>
    (await rowsOf([{ column, op: "duplicate", ...(value ? { value } : {}) }]).expect(200)).body;

  beforeAll(async () => {
    app = await startApp({
      env: { ADMIN_API_KEY: ADMIN_TEST_KEY },
      override: (builder) =>
        builder.overrideProvider(DATA).useFactory({
          factory: (read: Db, write: Db | null) => createData(tablesOf({ lines }), { read, write }),
          inject: [ADMIN_DB, ADMIN_WRITE_DB],
        }),
    });
    const db = app.get<Db>(DB);
    await db.execute(sql`drop table if exists admin_dup_lines`);
    await db.execute(sql`create table admin_dup_lines (line text, kind text)`);
    await db.execute(
      sql`insert into admin_dup_lines (line, kind) values ('two', 'x'), ('Two', 'x'), ('three', 'y'), (null, 'y'), (null, 'y')`,
    );
  });

  afterAll(async () => {
    await app.get<Db>(DB).execute(sql`drop table if exists admin_dup_lines`);
    await app.close();
  });

  it("keeps the rows whose value another row holds too, as a unique index compares", async () => {
    // 'two' and 'Two' differ; the empty values are shared with none.
    expect((await duplicates()).total).toBe(0);
    expect((await duplicates({ ignoreCase: true })).total).toBe(2);
    // Over two columns, with and without the case.
    expect((await duplicates({ with: ["kind"] })).total).toBe(0);
    expect((await duplicates({ with: ["kind"], ignoreCase: true })).total).toBe(2);
    // Another column of the same table, alone: 'x' twice and 'y' three times.
    expect((await duplicates(undefined, "kind")).total).toBe(5);
  });

  it("answers the rows, and refuses a value it does not read", async () => {
    for (const value of ["text", ["kind"], { with: "kind" }, { ignoreCase: "yes" }]) {
      await rowsOf([{ column: "line", op: "duplicate", value }]).expect(400);
    }
    await rowsOf([{ column: "line", op: "duplicate", value: { with: ["nope"] } }]).expect(400);
  });
});
