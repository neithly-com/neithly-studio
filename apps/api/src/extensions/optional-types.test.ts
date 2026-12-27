import { type InstallResult, readLock } from "@repo/extensions/apply";
import { describe, expect, it } from "vitest";

import { matchInstalled, retyped, typesOf } from "#src/extensions/table-matches";

// A type an extension can do without, as the memberships of a project where each person has one
// group (ADR 0100): adding is not refused for want of its table, and the form of a table gives it.

const KEY = "acme--teams";
const MEMBERSHIPS = "acme--teams:memberships";
const GROUPS = "acme--teams:groups";
const TYPES = "packages/db/src/table-types.ts";

const email = { name: "email", label: "E-mail", kind: "text", unique: true };
const groups = {
  file: "src/groups.type.ts",
  label: "Groups",
  unique: true,
  columns: [{ name: "label", label: "Name", kind: "text" }],
};
const memberships = (more: object = { optional: true }, extra: object[] = []) => ({
  file: "src/memberships.type.ts",
  label: "Memberships",
  unique: true,
  ...more,
  columns: [
    { name: "person", label: "Person", kind: "link", to: "users" },
    { name: "group", label: "Group", kind: "link", to: "groups" },
    ...extra,
  ],
});
const lockOf = (...types: object[]) =>
  readLock(
    JSON.stringify({
      version: 10,
      extensions: {
        [KEY]: {
          id: "acme/teams",
          version: "1.0.0",
          source: { repository: "acme/teams", folder: "", commit: "c".repeat(40) },
          plan: "",
          settings: {},
          apps: ["api"],
          files: [],
          tables: [],
          routes: [],
          nodes: [],
          providers: [],
          env: [],
          overrides: {},
          people: [email],
          types,
        },
      },
    }),
  );

const BRANCH = new Map([
  ["packages/db/src/schema.ts", `export * from "./tables/clients.table";\n`],
  [
    "packages/db/src/tables/clients.table.ts",
    `import { snakeCase, text, uuid } from "drizzle-orm/pg-core";

export const clientsTable = snakeCase.table("clients", {
  id: uuid().primaryKey(),
  courriel: text().notNull().unique(),
  prenom: text(),
});
`,
  ],
  [
    "packages/db/src/tables/teams.table.ts",
    `import { snakeCase, text, uuid } from "drizzle-orm/pg-core";

export const teamsTable = snakeCase.table("teams", { id: uuid().primaryKey(), title: text() });
`,
  ],
  [
    "packages/db/src/tables/memberships.table.ts",
    `import { snakeCase, uuid } from "drizzle-orm/pg-core";

export const membershipsTable = snakeCase.table("memberships", {
  id: uuid().primaryKey(),
  personId: uuid(),
  groupId: uuid(),
});
`,
  ],
]);
const people = {
  type: "users",
  table: { name: "clients" },
  name: ["prenom"],
  columns: { [KEY]: { email: { column: "courriel" } } },
};
const teams = {
  type: GROUPS,
  table: { name: "teams" },
  columns: { [KEY]: { label: { column: "title" } } },
};
const given = {
  type: MEMBERSHIPS,
  table: { name: "memberships" },
  columns: { [KEY]: { person: { column: "personId" }, group: { column: "groupId" } } },
};
const nameOf = () => "Teams";

const resultOf = (lock: ReturnType<typeof lockOf>): InstallResult => ({
  changes: [],
  lock,
  problems: [],
  warnings: [],
  merges: [],
  tables: [],
  gone: [],
  closedRoutes: [],
});

/** What adding the extension, locked as `lock`, says of the tables, and writes. */
function adding(lock: ReturnType<typeof lockOf>, chosen: Parameters<typeof matchInstalled>[2]) {
  const result = resultOf(lock);
  const shown = matchInstalled(result, [KEY], chosen, BRANCH, nameOf);
  return { shown, problems: result.problems, changes: result.changes };
}
const applied = (changes: readonly { path: string; content: string | null }[]) =>
  new Map([
    ...BRANCH,
    ...changes.flatMap(({ path, content }) => (content ? [[path, content] as const] : [])),
  ]);

describe("adding an extension that asks for a type a project may do without", () => {
  it("is not refused for want of a table, asks only the required types and writes no entry", () => {
    const { shown, problems, changes } = adding(lockOf(groups, memberships()), [people, teams]);

    expect(problems).toEqual([]);
    expect(shown?.map(({ type }) => type)).toEqual(["users", GROUPS]);
    const written = changes.find(({ path }) => path === TYPES)?.content ?? "";
    expect(written).toContain("clients");
    expect(written).not.toContain("memberships");
  });

  it("still asks for the required types", () => {
    const { problems } = adding(lockOf(groups, memberships()), [people]);

    expect(problems).toEqual([
      "Teams works on a table of the project: choose the one of the type Groups",
    ]);
  });

  it("is given afterwards from a table, with its links to the users and the groups, then removed", () => {
    const first = adding(lockOf(groups, memberships()), [people, teams]);
    const branch = applied(first.changes);
    const lock = lockOf(groups, memberships());
    expect(typesOf(lock, branch, nameOf)?.find(({ type }) => type === MEMBERSHIPS)?.tables).toEqual(
      [],
    );

    const add = retyped(lock, branch, { match: given }, nameOf);
    expect(add.problems).toEqual([]);
    const after = applied(add.changes);
    const text = after.get(TYPES) ?? "";
    expect(text).toContain("memberships");
    expect(text).toContain("personId");
    expect(typesOf(lock, after, nameOf)?.find(({ type }) => type === MEMBERSHIPS)?.tables).toEqual([
      expect.objectContaining({ table: "memberships" }),
    ]);

    const remove = retyped(
      lock,
      after,
      { leaves: { type: MEMBERSHIPS, table: "memberships" } },
      nameOf,
    );
    expect(remove.problems).toEqual([]);
    expect(applied(remove.changes).get(TYPES) ?? "").not.toContain("memberships");
  });

  it("refuses a table chosen at add, or that has the type already, without a required column", () => {
    const lacking = { ...given, columns: { [KEY]: { group: { column: "groupId" } } } };
    const chosen = adding(lockOf(groups, memberships()), [people, teams, lacking]);
    expect(chosen.problems).toEqual([expect.stringContaining("Person")]);

    const first = adding(lockOf(groups, memberships()), [people, teams]);
    const branch = applied(
      retyped(lockOf(groups, memberships()), applied(first.changes), { match: given }, nameOf)
        .changes,
    );
    // A version that asks one more required column of a table that has the type already.
    const more = memberships({ optional: true }, [{ name: "role", label: "Role", kind: "text" }]);
    const result = resultOf(lockOf(groups, more));
    matchInstalled(result, [KEY], [], branch, nameOf);
    expect(result.problems).toEqual([expect.stringContaining("Role")]);
  });

  it("asks for the type once a version makes it required, and for nothing once it is optional", () => {
    expect(adding(lockOf(groups, memberships({})), [people, teams]).problems).toEqual([
      "Teams works on a table of the project: choose the one of the type Memberships",
    ]);
    expect(adding(lockOf(groups, memberships()), [people, teams]).problems).toEqual([]);
  });
});
