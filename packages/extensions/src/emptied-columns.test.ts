import { describe, expect, it } from "vitest";

import { emptiedColumnProblems } from "./emptied-columns";

describe("a column emptied when its person goes", () => {
  const table = (person: string, extras = "") =>
    emptiedColumnProblems(
      "src/notes.table.ts",
      `import { table } from "@neithly-com/sdk/table";
export const notes = table("notes", { id: uuid().primaryKey(), person: ${person} }${extras});`,
    );
  const emptied = `people.link({ onDelete: "set null" })`;

  it("is refused where it may not be empty", () => {
    const refused = [expect.stringContaining("person is emptied when its person goes")];
    expect(table(`${emptied}.notNull()`)).toEqual(refused);
    expect(table(`${emptied}.primaryKey()`)).toEqual(refused);
    expect(table(emptied, ", (t) => [primaryKey({ columns: [t.id, t.person] })]")).toEqual(refused);
  });

  it("is taken where it may, and so is one that goes with its person", () => {
    expect(table(emptied, ", (t) => [primaryKey({ columns: [t.id] })]")).toEqual([]);
    expect(table("people.link().primaryKey()")).toEqual([]);
    expect(table(`people.link({ onDelete: "cascade" }).notNull()`)).toEqual([]);
  });
});
