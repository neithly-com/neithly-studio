import { describe, expect, it } from "vitest";

import { matchTables } from "./match-tables";
import { withRealLinks } from "./real-links";
import { TABLE_TYPES_PATH } from "./table-types";

const files = (): [string, string][] => [
  ["packages/db/src/schema.ts", `export * from "./tables/clients.table";\n`],
  [
    "packages/db/src/tables/clients.table.ts",
    `import { snakeCase, uuid } from "drizzle-orm/pg-core";

export const clientsTable = snakeCase.table("clients", { id: uuid().primaryKey() });
`,
  ],
];

describe("a table kept after its extension", () => {
  const PATH = "packages/db/src/kept/acme--login/sessions.table.ts";
  const text = `import { snakeCase, text, uuid } from "drizzle-orm/pg-core";

import { people } from "./people.people";

export const sessionsTable = snakeCase.table("acme_sessions", {
  id: uuid().primaryKey(),
  person: people.link({ onDelete: "cascade" }).notNull(),
  token: text().notNull(),
});
`;

  it("points at the table of the project with a real foreign key", () => {
    const types = matchTables(files(), [
      { type: "users", label: "Users", unique: true, table: { name: "clients" }, asked: [] },
    ]).files[0]!.text;
    const kept = withRealLinks(PATH, text, { people: "users" }, [
      ...files(),
      [TABLE_TYPES_PATH, types],
    ])!;
    expect(kept).toContain(
      'person: uuid().references(() => clientsTable.id, { onDelete: "cascade" }).notNull()',
    );
    expect(kept).toContain('import { clientsTable } from "../../tables/clients.table";');
    expect(kept).not.toContain("people");
  });

  it("is not written when the table it points at has no type any more", () => {
    expect(withRealLinks(PATH, text, { people: "users" }, files())).toBeUndefined();
  });
});
