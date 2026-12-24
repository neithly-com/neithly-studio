// Uniqueness over columns and indexes of a table (#532): read from, and written in, its third argument.
import { describe, expect, it } from "vitest";

import { applyChanges, type Edit, editWorkflow } from "./edit";
import { readFile } from "./read-file";
import type { IndexedTable } from "./types";

const PATH = "packages/db/src/tables/chantiers.table.ts";

const chantiers = `import { snakeCase, text, uuid } from "drizzle-orm/pg-core";

export const chantiersTable = snakeCase.table("chantiers", {
  id: uuid().primaryKey(),
  nom: text().notNull(),
  ville: text(),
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

describe("uniqueness and indexes over several columns (#532)", () => {
  it("adds a uniqueness over two columns, with its import, and reads it back", () => {
    const text = edited(chantiers, {
      kind: "index-add",
      table: 0,
      index: { kind: "unique", columns: ["nom", "ville"] },
    });
    expect(text).toContain("(table) => [\n  unique().on(table.nom, table.ville),\n]");
    expect(text).toContain('import { snakeCase, text, unique, uuid } from "drizzle-orm/pg-core";');
    expect(tableOf(text).indexes).toMatchObject([{ kind: "unique", columns: ["nom", "ville"] }]);
  });

  it("adds an index with a name it makes up, next to what is there, and takes them off", () => {
    const first = edited(chantiers, {
      kind: "index-add",
      table: 0,
      index: { kind: "unique", columns: ["nom"], name: "nom_unique" },
    });
    const both = edited(first, {
      kind: "index-add",
      table: 0,
      index: { kind: "index", columns: ["ville"] },
    });
    expect(both).toContain('index("chantiers_ville_idx").on(table.ville)');
    expect(tableOf(both).indexes?.map((index) => index.kind)).toEqual(["unique", "index"]);
    const [one] = tableOf(both).indexes!;
    const without = edited(both, { kind: "index-remove", table: 0, at: one!.at.from });
    expect(tableOf(without).indexes).toMatchObject([{ kind: "index", columns: ["ville"] }]);
    expect(without).not.toContain("unique");
    const [last] = tableOf(without).indexes!;
    expect(edited(without, { kind: "index-remove", table: 0, at: last!.at.from })).toBe(chantiers);
  });

  it("refuses a column the table does not have, and none", () => {
    const refusal = (columns: string[]) => {
      const result = editWorkflow(PATH, chantiers, {
        kind: "index-add",
        table: 0,
        index: { kind: "index", columns },
      });
      return "refused" in result ? result.refused : undefined;
    };
    expect(refusal(["nope"])).toBe("The column nope is not in this table.");
    expect(refusal([])).toBe("A uniqueness or an index covers at least one column.");
  });
});
