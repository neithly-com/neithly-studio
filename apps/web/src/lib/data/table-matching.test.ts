import type { TableColumn } from "@repo/element-index";
import { describe, expect, it } from "vitest";

import { BASIC, GITHUB, need } from "#src/components/table-types/fixture";
import { createdMatching, linesOf, matchingOf } from "#src/lib/data/table-matching";

// The same name for two things of different kinds, by two extensions.
const lines = linesOf({
  type: "users",
  asked: [
    { extension: BASIC, columns: [need("level", "Niveau", "text")] },
    { extension: GITHUB, columns: [need("level", "Niveau", "number")] },
  ],
});
const created = [{ create: "level" }, { create: "level_2" }];

describe("the new columns offered for what is asked", () => {
  it("have a name each, in a table of the project as in a new one", () => {
    const { answers } = matchingOf({
      table: { name: "clients", columns: [] },
      lines,
      typed: undefined,
      targetOf: () => undefined,
      adds: true,
    });
    expect(Object.values(answers)).toEqual(created);
    expect(Object.values(createdMatching("clients", lines, []).answers)).toEqual(created);
  });
});

describe("a link of a table to itself", () => {
  const AT = { from: 0, to: 1, line: 1, endLine: 1 };
  const parent = linesOf({
    type: "groups",
    asked: [
      {
        extension: BASIC,
        columns: [need("parent", "Parent", "link", { to: "self", optional: true })],
      },
    ],
  });
  const equipes = (columns: TableColumn[]) => ({
    name: "equipes",
    declaredAs: "equipesTable",
    columns: [{ name: "id", type: "uuid", primaryKey: true as const, at: AT }, ...columns],
  });
  const answerFor = (table: ReturnType<typeof equipes>) =>
    Object.values(
      matchingOf({
        table,
        lines: parent,
        typed: undefined,
        targetOf: () => table.columns[0],
        adds: true,
      }).answers,
    );

  it("is matched by the foreign key to the table, whatever the column is called", () => {
    const table = equipes([
      {
        name: "parent_id",
        type: "uuid",
        at: AT,
        references: { table: "equipesTable", column: "id" },
      },
    ]);
    expect(answerFor(table)).toEqual([{ column: "parent_id" }]);
  });

  it("is not matched by a column that points at another table, which is left for the person to choose", () => {
    const table = equipes([
      { name: "owner_id", type: "uuid", at: AT, references: { table: "usersTable", column: "id" } },
    ]);
    expect(answerFor(table)).toEqual([null]);
  });
});

describe("a link of the people to a table of the project", () => {
  const AT = { from: 0, to: 1, line: 1, endLine: 1 };
  const group = linesOf({
    type: "users",
    asked: [
      {
        extension: BASIC,
        columns: [need("group", "Group", "link", { to: "groups", optional: true })],
      },
    ],
  });
  const target = { name: "id", type: "uuid", primaryKey: true as const, at: AT };
  const people = (columns: TableColumn[]) => ({
    name: "auth_users",
    columns: [{ name: "id", type: "uuid", primaryKey: true as const, at: AT }, ...columns],
  });
  const answerFor = (table: ReturnType<typeof people>, known = true) =>
    Object.values(
      matchingOf({
        table,
        lines: group,
        typed: undefined,
        targetOf: () => (known ? target : undefined),
        adds: true,
      }).answers,
    );

  it("is matched by the column the code has under the name a new one would get", () => {
    expect(answerFor(people([{ name: "group_id", type: "uuid", at: AT }]))).toEqual([
      { column: "group_id" },
    ]);
  });

  it("offers no new column while the table it points at is not chosen, the code's one included", () => {
    expect(answerFor(people([{ name: "group_id", type: "uuid", at: AT }]), false)).toEqual([null]);
    expect(answerFor(people([]), false)).toEqual([null]);
  });

  it("is a new column when the code has one of that name that cannot hold it", () => {
    expect(answerFor(people([{ name: "group_id", type: "text", at: AT }]))).toEqual([
      { create: "group_id_2" },
    ]);
  });
});
