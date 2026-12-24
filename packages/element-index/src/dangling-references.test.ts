import { describe, expect, it } from "vitest";

import { danglingReferences } from "./dangling-references";
import { readFile } from "./read-file";
import type { IndexedTable } from "./types";

// A table deleted while another still points at it (scenario 13, R4).

const IMPORTS = `import { text, uuid, snakeCase } from "drizzle-orm/pg-core";\n`;

const tables = (path: string, code: string) =>
  readFile(path, `${IMPORTS}${code}`).elements.filter(
    (element): element is IndexedTable => element.kind === "table",
  );

const AUTHORS = tables(
  "packages/db/src/tables/authors.table.ts",
  `export const authorsTable = snakeCase.table("authors", { id: uuid().primaryKey() });`,
);
const BOOKS = tables(
  "packages/db/src/tables/books.table.ts",
  `export const booksTable = snakeCase.table("books", {
  id: uuid().primaryKey(),
  author_id: uuid().references(() => authorsTable.id),
  title: text(),
});`,
);

describe("foreign keys left pointing at a deleted table", () => {
  it("names the table, the column and the file that keep the pointer", () => {
    expect(danglingReferences(AUTHORS, BOOKS)).toEqual([
      {
        path: "packages/db/src/tables/books.table.ts",
        table: "books",
        column: "author_id",
        target: "authors",
      },
    ]);
  });

  it("says nothing when no kept table points at it", () => {
    expect(danglingReferences(AUTHORS, [])).toEqual([]);
    expect(danglingReferences([], BOOKS)).toEqual([]);
  });
});
