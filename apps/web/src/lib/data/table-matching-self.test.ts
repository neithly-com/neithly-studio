import { readFile, type IndexedTable } from "@repo/element-index";
import { describe, expect, it } from "vitest";

import { BASIC, need } from "#src/components/table-types/fixture";
import { targetsIn } from "#src/components/table-types/table-types";
import { linesOf, matchingOf } from "#src/lib/data/table-matching";

// A link of a table to itself, from the source of the table as a project writes it, read by the real
// reader of the index, and matched as the add window does when a table is picked (#2460).

const IMPORTS = `import { text, uuid, type AnyPgColumn, snakeCase } from "drizzle-orm/pg-core";\n`;

const tableOf = (reference: string) => {
  const code = `${IMPORTS}export const equipesTable = snakeCase.table("equipes", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  parent_id: uuid("parent_id")${reference},
});`;
  const found = readFile("packages/db/src/tables/equipes.table.ts", code).elements.find(
    (element): element is IndexedTable => element.kind === "table",
  );
  if (!found) throw new Error("no table read");
  return found;
};

const parent = linesOf({
  type: "groups",
  asked: [
    {
      extension: BASIC,
      columns: [need("parent", "Parent", "link", { to: "self", optional: true })],
    },
  ],
});

describe("a link to the table itself, read from the code of the table", () => {
  it.each([
    ["a return type", ".references((): AnyPgColumn => equipesTable.id)"],
    ["no return type", ".references(() => equipesTable.id)"],
    // The usual form: the annotation that avoids the circularity error, and an option.
    [
      "a return type and an option",
      '.references((): AnyPgColumn => equipesTable.id, { onDelete: "set null" })',
    ],
  ])("takes parent_id when a table is picked, with %s", (_, reference) => {
    const table = tableOf(reference);
    // The reader itself understands the form: the foreign key is read, with the name of the variable.
    expect(table.declaredAs).toBe("equipesTable");
    expect(table.columns.find(({ name }) => name === "parent_id")?.references).toMatchObject({
      table: "equipesTable",
      column: "id",
    });
    // What the hook holds before the person picks: nothing chosen, no type yet.
    const targetOf = targetsIn([table], [], {});
    const { answers } = matchingOf({
      table,
      lines: parent,
      typed: undefined,
      targetOf,
      adds: true,
    });
    expect(Object.values(answers)).toEqual([{ column: "parent_id" }]);
  });
});
