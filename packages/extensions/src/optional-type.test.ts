import { describe, expect, it } from "vitest";

import { buildPlans } from "./build";
import { lockedNeeds } from "./keep-tables";
import { planSchema } from "./plan";
import { tableNeedsOf } from "./table-needs";
import { FILES } from "./table-needs.fixture";

// A type a project may have no table of (ADR 0100): read from the code, kept in the plan and the
// lock, and nothing points at it.

const MEMBERSHIPS = (
  options = "unique: true, optional: true",
) => `import { column, tableType } from "@neithly-com/sdk/table";

import { people } from "../people";
import { groups } from "./groups.type";

export const memberships = tableType("Memberships", {
  ${options},
  columns: { person: column("Person", people.link()), group: column("Group", groups.link()) },
});
`;
const files = (memberships = MEMBERSHIPS(), more: Record<string, string> = {}) => ({
  ...FILES,
  "src/types/memberships.type.ts": memberships,
  ...more,
});
const problemsOf = (all: Record<string, string>) => tableNeedsOf(all).problems;

describe("a table type an extension can do without", () => {
  it("is read as optional from its code, and a required type says nothing of it", () => {
    const { types, problems } = tableNeedsOf(files());

    expect(problems).toEqual([]);
    expect(types.map(({ label, optional }) => [label, optional])).toEqual([
      ["Groups", undefined],
      ["Memberships", true],
    ]);
    expect(types[1]).toMatchObject({ unique: true, optional: true });
    expect(types[0]).not.toHaveProperty("optional");
  });

  it("is kept in the plan and in the lock, and a required type leaves them as they were", () => {
    const { plans, problems } = buildPlans({ id: "acme/teams", targets: ["nestjs"] }, files());
    const [{ plan }] = plans as [(typeof plans)[number]];

    expect(problems).toEqual([]);
    expect(planSchema.parse(plan)).toEqual(plan);
    const { types } = lockedNeeds(plan);
    expect(types?.find(({ label }) => label === "Memberships")).toMatchObject({ optional: true });
    expect(types?.find(({ label }) => label === "Groups")).not.toHaveProperty("optional");
  });

  it("may point at a required type and at the people", () => {
    expect(problemsOf(files())).toEqual([]);
  });

  it.each([
    ["unique: true, optional: false", "optional is true or left out"],
    ["unique: true, optional: isOptional", "optional is true or left out"],
    ["unique: false, optional: true", "only beside unique: true"],
  ])("refuses it written %s", (options, said) => {
    expect(problemsOf(files(MEMBERSHIPS(options)))).toEqual([expect.stringContaining(said)]);
  });

  it("refuses a link to it from a table, imported", () => {
    const notes = `import { table } from "@neithly-com/sdk/table";
import { uuid } from "drizzle-orm/pg-core";

import { memberships } from "./types/memberships.type";

export const notes = table("notes", { id: uuid().primaryKey(), member: memberships.link() });
`;

    expect(problemsOf(files(MEMBERSHIPS(), { "src/notes.table.ts": notes }))).toEqual([
      "src/notes.table.ts: nothing points at memberships: a project may have no table of that type",
    ]);
  });

  it("refuses a link to it from a column asked for, imported or in its own file", () => {
    const imported = `import { column, users } from "@neithly-com/sdk/table";

import { memberships } from "./types/memberships.type";

export const people = users.with({ member: column("Member", memberships.link()) });
`;
    const local =
      MEMBERSHIPS().replace(
        'import { column, tableType } from "@neithly-com/sdk/table";',
        'import { column, tableType, users } from "@neithly-com/sdk/table";',
      ) + 'export const others = users.with({ member: column("Member", memberships.link()) });\n';

    expect(problemsOf(files(MEMBERSHIPS(), { "src/people.ts": imported }))).toEqual([
      expect.stringContaining("nothing points at memberships"),
    ]);
    expect(problemsOf(files(local))).toEqual([
      "src/types/memberships.type.ts: nothing points at memberships: a project may have no table of that type",
    ]);
  });
});
