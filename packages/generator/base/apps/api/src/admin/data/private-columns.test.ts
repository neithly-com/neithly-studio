import { privateColumn } from "@repo/db";
import { snakeCase, text, uuid } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { describeTable } from "#src/admin/data/data";
import { tablesResponse } from "#src/admin/data/data.controller";

// Pure: no database. A table as the code of a project declares it, with a column marked private.
const users = snakeCase.table("private_probe_users", {
  id: uuid().primaryKey(),
  email: text().notNull(),
  password_hash: privateColumn(text().notNull()),
});

describe("the private columns of the admin API (revision 23)", () => {
  it("says which columns the code marks private, and none else", () => {
    const columns = describeTable(users).columns;

    expect(columns.map((column) => [column.name, column.private])).toEqual([
      ["id", undefined],
      ["email", undefined],
      ["password_hash", true],
    ]);
  });

  it("leaves the column as it was: its type and its constraints", () => {
    const hash = describeTable(users).columns.find((column) => column.name === "password_hash");

    expect(hash).toMatchObject({ type: "text", notNull: true, primaryKey: false });
  });

  it("refuses what is not a column builder", () => {
    expect(() => privateColumn({} as never)).toThrow("privateColumn takes a column");
  });

  it("keeps the mark in the response of the tables route, which serializes through its schema", () => {
    const response = tablesResponse.parse({
      writes: true,
      tables: [describeTable(users)],
    });

    expect(response.tables[0]?.columns.map((column) => column.private)).toEqual([
      undefined,
      undefined,
      true,
    ]);
  });
});
