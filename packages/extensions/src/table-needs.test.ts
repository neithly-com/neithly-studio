import { describe, expect, it } from "vitest";

import { type InstallInput, LOCK_FILE, planInstall, planRemove, readLock } from "./apply";
import { buildPlans } from "./build";
import { extensionSchema } from "./extension";
import { permissionProblems } from "./permissions";
import { planSchema, problemsOfPlan } from "./plan";
import { tableNeedsOf } from "./table-needs";

const PEOPLE = `import { column, users } from "@neithly-com/sdk/table";
import { boolean, text } from "drizzle-orm/pg-core";

export const people = users.with({
  // The address they sign in with.
  email: column("E-mail", text(), { unique: true, ignoreCase: true }),
  blocked: column('Blocked account', boolean(), { optional: true }),
});
`;
const GROUPS = `import { column, self, tableType } from "@neithly-com/sdk/table";
import { text } from "drizzle-orm/pg-core";

import { people } from "../people";

export const groups = tableType("Groups", {
  unique: true,
  columns: {
    name: column("Name", text()),
    parent: column("Parent group", self(), { optional: true }),
    owner: column("Owner", people.link()),
  },
});
`;
const FILES = { "src/people.ts": PEOPLE, "src/types/groups.type.ts": GROUPS };
const email = {
  name: "email",
  label: "E-mail",
  kind: "text",
  unique: true,
  ignoreCase: true,
};
const blocked = { name: "blocked", label: "Blocked account", kind: "boolean", optional: true };

/** The problems of one `users.with` with that column. */
const asked = (column: string) =>
  tableNeedsOf({
    "src/people.ts": `import { column, self, users } from "@neithly-com/sdk/table";
import { boolean, jsonb, text } from "drizzle-orm/pg-core";
export const people = users.with({ email: ${column} });`,
  }).problems;

describe("what an extension asks of the tables of a project", () => {
  it("says each column with its label, its kind and its options, and what it points at", () => {
    expect(tableNeedsOf(FILES)).toEqual({
      users: [{ file: "src/people.ts", columns: [email, blocked] }],
      types: [
        {
          file: "src/types/groups.type.ts",
          label: "Groups",
          unique: true,
          columns: [
            { name: "name", label: "Name", kind: "text" },
            { name: "parent", label: "Parent group", kind: "link", to: "self", optional: true },
            { name: "owner", label: "Owner", kind: "link", to: "users" },
          ],
        },
      ],
      problems: [],
    });
  });

  it("follows the names a file imports, and takes no method of another object for one", () => {
    const text = `import { column as ask, users as accounts } from "@neithly-com/sdk/table";
import { text as string } from "drizzle-orm/pg-core";
export const people = accounts.with({ email: ask("E-mail", string()) });
export const rows = (db, users) => db.with(users).select();
`;
    expect(tableNeedsOf({ "src/a.ts": text })).toEqual({
      users: [{ file: "src/a.ts", columns: [{ name: "email", label: "E-mail", kind: "text" }] }],
      types: [],
      problems: [],
    });
  });

  it("asks for the table of people with no column of it", () => {
    const text = `import { users } from "@neithly-com/sdk/table";\nexport const people = users.with({});`;
    expect(tableNeedsOf({ "src/a.ts": text }).users).toEqual([{ file: "src/a.ts", columns: [] }]);
  });

  it.each([
    ["column(LABEL, text())", "its label as a string"],
    ['column("E-mail", text().notNull())', "with nothing after it"],
    ['column("E-mail", jsonb())', "write one of boolean()"],
    ['column("E-mail", others.link())', "write one of boolean()"],
    ['column("E-mail", text(), { optional: isOptional })', "each true or left out"],
    ['column("E-mail", text(), { required: true })', "each true or left out"],
    ['column("E-mail", text(), options)', "each true or left out"],
    ['column("Blocked", boolean(), { ignoreCase: true })', "ignoreCase is for a text"],
    ["shared.email", "is written column("],
  ])("refuses %s, with how to write it", (column, said) => {
    expect(asked(column)).toEqual([expect.stringContaining(said)]);
  });

  it("refuses columns that are not written there, or asked of another table", () => {
    const from = `import { column, users } from "@neithly-com/sdk/table";
import { text } from "drizzle-orm/pg-core";\n`;
    expect(tableNeedsOf({ "src/a.ts": `${from}users.with(needs);` }).problems).toEqual([
      "src/a.ts: the columns it asks for are not written there as { name: column(…) }",
    ]);
    const others = `${from}const teams = groups.with({ room: column("Room", text()) });`;
    expect(tableNeedsOf({ "src/a.ts": others }).problems).toEqual([
      expect.stringContaining("only users.with can be asked for columns"),
    ]);
  });

  it.each([
    ['import * as t from "@neithly-com/sdk/table";\nt.users.with({});', "whole or hands it on"],
    ['export { users } from "@neithly-com/sdk/table";', "whole or hands it on"],
    ['import { users } from "@neithly-com/sdk/table";\nusers.with<{}>({});', "users.with({ … })"],
    ['import { users } from "@neithly-com/sdk/table";\nexport { users };', "users.with({ … })"],
    [
      'import { tableType } from "@neithly-com/sdk/table";\nconst t = tableType;',
      "are only called",
    ],
  ])("refuses to ask in a way it does not read: %s", (text, said) => {
    expect(tableNeedsOf({ "src/a.ts": text }).problems).toEqual([expect.stringContaining(said)]);
  });

  it("takes another thing of the same name for what it is", () => {
    const text = `import { users } from "@neithly-com/sdk/table";
export const people = users.with({});
type Page = { users?: string[] };
class Api { users() { const users = this.all.users; } }`;
    expect(tableNeedsOf({ "src/a.ts": text }).problems).toEqual([]);
  });

  it("refuses a table that points at a person through a file that hands them on", () => {
    const from = (file: string) => ({
      "src/people.ts": PEOPLE,
      "src/index.ts": 'export { people } from "./people";',
      "src/a.table.ts": `import { people } from "${file}";\nexport const a = { owner: people.link() };`,
    });
    expect(tableNeedsOf(from("./people")).problems).toEqual([]);
    expect(tableNeedsOf(from("./index")).problems).toEqual([
      "src/a.table.ts: import people from the file that makes it, not from one that hands it on",
    ]);
  });

  it("refuses one name asked in two ways, and takes it asked twice the same", () => {
    const other = PEOPLE.replace("ignoreCase: true", "optional: true");
    expect(tableNeedsOf({ "src/a.ts": PEOPLE, "src/b.ts": PEOPLE }).problems).toEqual([]);
    expect(tableNeedsOf({ "src/a.ts": PEOPLE, "src/b.ts": other }).problems).toEqual([
      "src/b.ts: email is asked otherwise in src/a.ts: share one users.with",
    ]);
  });

  it("refuses a type out of its file, two of one name, and one that does not say for how many", () => {
    const where = "a type of a table is alone in a file named after it";
    expect(tableNeedsOf({ "src/groups.ts": GROUPS }).problems).toContainEqual(
      expect.stringContaining(where),
    );
    const twice = { "src/a/groups.type.ts": GROUPS, "src/b/groups.type.ts": GROUPS };
    expect(tableNeedsOf({ ...twice, "src/people.ts": PEOPLE }).problems).toEqual([
      "src/b/groups.type.ts and src/a/groups.type.ts would be one type: give one another name",
    ]);
    const open = { ...FILES, "src/types/groups.type.ts": GROUPS.replace("unique: true,", "") };
    expect(tableNeedsOf(open).problems).toEqual([
      expect.stringContaining("unique as true or false"),
    ]);
  });
});

describe("an extension that asks, in its plan and in a project", () => {
  const RUNTIME = [
    { path: "package.json", content: "{}" },
    {
      path: "src/table/project.ts",
      content: "export const types = {};\n",
      needs: "drizzle-orm" as const,
    },
  ];
  const DATABASE = {
    "packages/db/src/schema.ts": "",
    "packages/db/package.json": '{ "dependencies": {} }',
  };
  const install = (id: string, more: Record<string, string> = DATABASE, files = FILES) => {
    const { plans, problems } = buildPlans({ id, targets: ["nestjs"] }, files);
    expect(problems).toEqual([]);
    const extension = extensionSchema.parse({
      manifest: 2,
      kind: "module",
      id,
      name: "Teams",
      version: "1.0.0",
      targets: ["nestjs"],
    });
    const project: Record<string, string | undefined> = {
      "pnpm-workspace.yaml": "catalog:\n  zod: 4.0.0\n  drizzle-orm: 1.0.0\n",
      "apps/api/package.json": "{}",
      "apps/api/src/app.module.ts": "@Module({ imports: [] })\nexport class AppModule {}\n",
      ...more,
    };
    const input: InstallInput = {
      extension,
      plan: plans[0]!.plan,
      settings: {},
      apps: [{ folder: "api", kind: "nestjs" }],
      source: { repository: id, folder: "", commit: "abc" },
      extensionFile: (path) => files[path as keyof typeof FILES],
      projectFile: (path) => project[path],
      sdkFiles: RUNTIME,
    };
    const result = planInstall(input);
    const written = new Map([
      ...Object.entries(project),
      ...result.changes.map(({ path, content }) => [path, content ?? undefined] as const),
    ]);
    return { plan: plans[0]!.plan, extension, result, written };
  };

  it("says it in the plan, which is valid, and asks for a tool that reads it", () => {
    const { plan, extension } = install("acme/teams");
    expect(plan.operations.map((each) => each.op)).toEqual(["files", "type", "people"]);
    expect(planSchema.parse(plan)).toEqual(plan);
    expect(problemsOfPlan(plan, "teams")).toEqual([]);
    expect(permissionProblems(plan, extension, "plans/default.json")).toEqual([
      expect.stringContaining(">=2026.12.27 or later, the first version with the types of tables"),
    ]);
  });

  it("needs a database in the project", () => {
    const { result } = install("acme/teams", {});
    expect(result.problems).toEqual([
      "The project has no packages/db/src/schema.ts: add the database to it first",
    ]);
  });

  it("keeps it in the lock, which an older tool refuses, and writes its key in the files", () => {
    const { result, written } = install("acme/teams");
    expect(result.problems).toEqual([]);
    const lock = readLock(written.get(LOCK_FILE)!);
    expect(lock.version).toBe(10);
    expect(lock.extensions["acme--teams"]).toMatchObject({
      types: [{ file: "src/types/groups.type.ts", label: "Groups", unique: true }],
      people: [email, blocked],
    });
    expect(written.get("packages/acme--teams/src/types/groups.type.ts")).toContain(
      '}, "acme--teams:groups");',
    );
  });

  it("installs two that bring a type of one name side by side, each under its own", () => {
    const lock = install("acme/teams").written.get(LOCK_FILE)!;
    const { result, written } = install("ada/clubs", { ...DATABASE, [LOCK_FILE]: lock });
    expect(result.problems).toEqual([]);
    expect(Object.keys(result.lock.extensions)).toEqual(["acme--teams", "ada--clubs"]);
    expect(written.get("packages/ada--clubs/src/types/groups.type.ts")).toContain(
      '}, "ada--clubs:groups");',
    );
  });

  it("gives the runtime the types of the project, and its checks the tables they come from", () => {
    const { written } = install("acme/teams");
    expect(written.get("packages/extension-sdk/src/table/project.ts")).toContain(
      'export { types } from "../../../db/src/table-types";',
    );
    expect(written.get("packages/extension-sdk/turbo.json")).toContain("packages/db/src/**");
    expect(written.get("packages/db/package.json")).toContain("@repo/extension-sdk");
    // It has no table of its own: `packages/db` does not depend on it.
    expect(written.get("packages/db/package.json")).not.toContain("acme--teams");
    expect(written.get("packages/acme--teams/package.json")).toContain("drizzle-orm");
  });

  describe("removed", () => {
    const SESSIONS = `import { table } from "@neithly-com/sdk/table";
import { uuid } from "drizzle-orm/pg-core";

import { people as persons } from "./people";

export const sessions = table("sessions", { id: uuid().primaryKey(), person: persons.link() });
`;
    const files = { ...FILES, "src/sessions.table.ts": SESSIONS };
    const remove = (realLinks?: Parameters<typeof planRemove>[0]["realLinks"]) => {
      const { written } = install("acme/teams", DATABASE, files);
      return planRemove({
        slug: "acme--teams",
        deleteTables: false,
        projectFile: (path) => written.get(path),
        sdkFiles: RUNTIME,
        imported: () => false,
        ...(realLinks ? { realLinks } : {}),
      });
    };

    it("keeps a table with the foreign keys the project gives, and leaves the runtime as it was", () => {
      const { changes, problems, warnings } = remove(
        (_, __, types) => `kept ${JSON.stringify(types)}`,
      );
      const of = (path: string) => changes.find((each) => each.path === path)?.content;
      expect(problems).toEqual([]);
      expect(warnings).toEqual([]);
      expect(of("packages/db/src/kept/acme--teams/sessions.table.ts")).toBe(
        'kept {"persons":"users"}',
      );
      expect(of("packages/extension-sdk/src/table/project.ts")).toBe("export const types = {};\n");
      expect(of("packages/extension-sdk/turbo.json")).toBeNull();
    });

    it("is refused when the project no longer says which table it points at", () => {
      expect(remove(() => undefined).problems).toEqual([
        "The table teams_sessions cannot be kept: packages/db/src/table-types.ts no longer says which table it points at",
      ]);
    });
  });
});
