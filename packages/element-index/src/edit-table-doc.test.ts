// The display name and the documentation of a table and its columns (#531): the `//` lines above.
import { describe, expect, it } from "vitest";

import { applyChanges, type Edit, editWorkflow } from "./edit";
import { readFile } from "./read-file";
import type { IndexedTable } from "./types";

const PATH = "packages/db/src/tables/chantiers.table.ts";

const chantiers = `import { snakeCase, text, uuid } from "drizzle-orm/pg-core";

export const chantiersTable = snakeCase.table("chantiers", {
  id: uuid().primaryKey(),
  nom: text().notNull(),
});
`;

function edited(text: string, edit: Edit) {
  const result = editWorkflow(PATH, text, edit);
  if ("refused" in result) throw new Error(result.refused);
  const after = applyChanges(text, result.changes);
  expect(readFile(PATH, after).problems).toEqual([]);
  return after;
}

const tableOf = (text: string) => readFile(PATH, text).elements[0] as IndexedTable;

describe("the display name and documentation of a table and its columns (#531)", () => {
  it("reads none from a table that has none", () => {
    const table = tableOf(chantiers);
    expect(table.label).toBeUndefined();
    expect(table.columns[1]).not.toHaveProperty("doc");
  });

  it("writes them above a column, at its indentation, and reads them back", () => {
    const text = edited(chantiers, {
      kind: "documentation",
      table: 0,
      column: "nom",
      label: "Site name",
      doc: "What the team calls it.\nShown on quotes.",
    });
    expect(text).toContain(
      "  id: uuid().primaryKey(),\n  // @name Site name\n  // What the team calls it.\n  // Shown on quotes.\n  nom: text().notNull(),",
    );
    const column = tableOf(text).columns[1];
    expect(column).toMatchObject({
      label: "Site name",
      doc: "What the team calls it.\nShown on quotes.",
    });
    expect(tableOf(text).columns[0]).not.toHaveProperty("label");
  });

  it("writes them above the table, replaces them, and takes them off", () => {
    const first = edited(chantiers, {
      kind: "documentation",
      table: 0,
      label: "Sites",
      doc: "One row per site.",
    });
    expect(first).toContain("// @name Sites\n// One row per site.\nexport const chantiersTable");
    expect(tableOf(first)).toMatchObject({ label: "Sites", doc: "One row per site." });
    const second = edited(first, { kind: "documentation", table: 0, doc: "Changed." });
    expect(second).toContain("// Changed.\nexport const chantiersTable");
    expect(second).not.toContain("@name");
    const none = edited(second, { kind: "documentation", table: 0 });
    expect(none).toBe(chantiers);
  });

  it("refuses a column the table does not have", () => {
    const result = editWorkflow(PATH, chantiers, {
      kind: "documentation",
      table: 0,
      column: "nope",
      doc: "x",
    });
    expect("refused" in result).toBe(true);
  });
});
