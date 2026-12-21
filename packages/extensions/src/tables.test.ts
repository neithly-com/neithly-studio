import { describe, expect, it } from "vitest";

import { columnsOf, renameTable, tableNameOf } from "./tables";

const users = `export const basicAuthUsers = defineTable(
  snakeCase.table("basic_auth_users", {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull().unique(),
    passwordHash: text("pwd").notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
);
`;

describe("the table of a module file", () => {
  it("reads its name and its columns, as the database has them", () => {
    expect(tableNameOf(users)).toBe("basic_auth_users");
    expect(columnsOf(users)).toEqual([
      { key: "id", name: "id" },
      { key: "email", name: "email" },
      { key: "passwordHash", name: "pwd" },
      { key: "createdAt", name: "created_at" },
    ]);
  });

  it("renames the table and its columns, keeping the keys of the code", () => {
    const renamed = renameTable(users, {
      name: "members",
      columns: { email: "mail", passwordHash: "secret", createdAt: "joined_at" },
    });
    if (!("content" in renamed)) throw new Error(renamed.problems.join());
    expect(tableNameOf(renamed.content)).toBe("members");
    expect(columnsOf(renamed.content)).toEqual([
      { key: "id", name: "id" },
      { key: "email", name: "mail" },
      { key: "passwordHash", name: "secret" },
      { key: "createdAt", name: "joined_at" },
    ]);
    // The options of a column stay after its name.
    expect(renamed.content).toContain('timestamp("joined_at", { withTimezone: true })');
    expect(renamed.content).toContain("basicAuthUsers");
  });

  it("changes nothing when nothing is asked", () => {
    expect(renameTable(users, {})).toEqual({ content: users });
  });

  it("refuses a name that is not a SQL name, an unknown column and two columns of one name", () => {
    expect(renameTable(users, { name: "Members; DROP" })).toMatchObject({
      problems: [expect.stringContaining("is not a table name")],
    });
    expect(renameTable(users, { columns: { nope: "x" } })).toEqual({
      problems: ["The table has no column nope"],
    });
    expect(renameTable(users, { columns: { email: "bad name" } })).toMatchObject({
      problems: [expect.stringContaining("is not a column name")],
    });
    expect(renameTable(users, { columns: { email: "id" } })).toEqual({
      problems: ["Two columns are named id"],
    });
  });
});
