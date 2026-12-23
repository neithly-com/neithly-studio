import { describe, expect, it } from "vitest";

import { fixTableFile } from "#src/migrations/migration-fix-tables";

const PATH = "packages/db/src/tables/clients.table.ts";

const dev = `import { snakeCase, text, uuid } from "drizzle-orm/pg-core";

export const clientsTable = snakeCase.table("clients", {
  id: uuid().primaryKey(),
  name: text().notNull(),
  price: text(),
});
`;

const branch = `import { integer, snakeCase, text, uuid } from "drizzle-orm/pg-core";

export const clientsTable = snakeCase.table("clients", {
  id: uuid().primaryKey(),
  name: text().notNull(),
  price: integer().notNull(),
  phoneNumber: text().notNull(),
  city: text().notNull(),
});
`;

describe("the table files a fix changes", () => {
  it("makes a required column optional, and nothing else", () => {
    const text = fixTableFile(PATH, branch, dev, [
      { table: "clients", column: "phone_number", action: "optional" },
    ]);
    expect(text).toContain("phoneNumber: text(),");
    expect(text).toContain("city: text().notNull(),");
  });

  it("takes off a column that Dev never had", () => {
    const text = fixTableFile(PATH, branch, dev, [
      { table: "clients", column: "city", action: "undo" },
    ]);
    expect(text).not.toContain("city");
    expect(text).toContain("phoneNumber: text().notNull(),");
  });

  it("puts a column back as Dev had it, keeping the other changes of the file", () => {
    const text = fixTableFile(PATH, branch, dev, [
      { table: "clients", column: "price", action: "undo" },
    ]);
    expect(text).toContain("price: text(),");
    expect(text).toContain("city: text().notNull(),");
  });

  it("leaves a file alone when a fix names no column of it", () => {
    expect(
      fixTableFile(PATH, branch, dev, [{ table: "orders", column: "x", action: "undo" }]),
    ).toBe(branch);
  });
});
