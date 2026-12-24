// A constraint over the whole row (#535): typed over `value`, written as a named `check` of the table.
import { describe, expect, it } from "vitest";

import { applyChanges, type Edit, editWorkflow } from "./edit";
import { readFile } from "./read-file";
import { rowCheckSql } from "./row-check";
import type { IndexedTable } from "./types";

const PATH = "packages/db/src/tables/devis.table.ts";

const devis = `import { integer, snakeCase, uuid } from "drizzle-orm/pg-core";

export const devisTable = snakeCase.table("devis", {
  id: uuid().primaryKey(),
  minimum: integer().notNull(),
  maximum: integer().notNull(),
});
`;

function attempt(text: string, edit: Edit) {
  const result = editWorkflow(PATH, text, edit);
  return "refused" in result ? result : applyChanges(text, result.changes);
}

function edited(text: string, edit: Edit) {
  const result = attempt(text, edit);
  if (typeof result !== "string") throw new Error(result.refused);
  expect(readFile(PATH, result).problems).toEqual([]);
  return result;
}

describe("the expression of a constraint over a row (#535)", () => {
  it("says comparisons, arithmetic and logic the way SQL does", () => {
    expect(
      rowCheckSql("value.maximum >= value.minimum * 2 && value.minimum !== 0", "table"),
    ).toEqual({
      sql: "${table.maximum} >= ${table.minimum} * 2 AND ${table.minimum} <> 0",
      columns: ["maximum", "minimum"],
    });
  });

  it("quotes the text it holds and refuses what SQL would not read the same", () => {
    expect(rowCheckSql('value.minimum != "o\'k"', "t")).toMatchObject({
      sql: "${t.minimum} <> 'o''k'",
    });
    expect(rowCheckSql("value.minimum > Math.max(1)", "t")).toEqual({ refused: "M" });
    expect(rowCheckSql("1 < 2", "t")).toEqual({ refused: "1 < 2" });
  });
});

describe("a constraint over the whole row, written in the table (#535)", () => {
  it("adds a named check with its imports, and the table reads it back", () => {
    const text = edited(devis, {
      kind: "check-add",
      table: 0,
      name: "maximum_above_minimum",
      expression: "value.maximum >= value.minimum",
    });
    expect(text).toContain(
      '(table) => [\n  check("maximum_above_minimum", sql`${table.maximum} >= ${table.minimum}`),\n]',
    );
    expect(text).toMatch(/import \{[^}]*\bcheck\b[^}]*\} from "drizzle-orm\/pg-core";/);
    expect(text).toContain('import { sql } from "drizzle-orm";');
    expect((readFile(PATH, text).elements[0] as IndexedTable).checks).toMatchObject([
      { name: "maximum_above_minimum" },
    ]);
  });

  it("takes it off, and the argument and the imports with it", () => {
    const added = edited(devis, {
      kind: "check-add",
      table: 0,
      name: "ordre",
      expression: "value.maximum > value.minimum",
    });
    const at = (readFile(PATH, added).elements[0] as IndexedTable).checks![0]!.at.from;
    const text = edited(added, { kind: "check-remove", table: 0, at });
    expect(text).not.toContain("check(");
    expect(text).not.toMatch(/\bcheck\b/);
  });

  it("refuses an unknown column, a bad name and an expression it does not read", () => {
    const base = { kind: "check-add" as const, table: 0 };
    expect(attempt(devis, { ...base, name: "a", expression: "value.prix > 0" })).toHaveProperty(
      "refused",
    );
    expect(
      attempt(devis, { ...base, name: "a b", expression: "value.maximum > 0" }),
    ).toHaveProperty("refused");
    expect(
      attempt(devis, { ...base, name: "a", expression: "value.maximum > foo()" }),
    ).toHaveProperty("refused");
  });
});
