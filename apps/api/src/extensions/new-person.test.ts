import { readFile } from "@repo/element-index";
import { type InstallResult, LOCK_FILE } from "@repo/extensions/apply";
import { describe, expect, it } from "vitest";

import { refuseUnknownFields, writeNewPerson } from "./new-person";

const TYPES = (
  columns: string,
) => `import { linked, tableTypes } from "@repo/extension-sdk/table-types";

import { clientsTable } from "./tables/clients.table";

export const types = tableTypes({
  users: linked(clientsTable, { id: "id", name: ["pseudo"], columns: { "acme--login": ${columns} } }),
});
`;

const branch = (columns: string) =>
  new Map([
    ["packages/db/src/schema.ts", `export * from "./tables/clients.table";\n`],
    [
      "packages/db/src/tables/clients.table.ts",
      `import { snakeCase, text, uuid, varchar } from "drizzle-orm/pg-core";

export const clientsTable = snakeCase.table("clients", {
  id: uuid().primaryKey().defaultRandom(),
  courriel: varchar({ length: 200 }).notNull(),
  pseudo: text(),
});
`,
    ],
    ["packages/db/src/table-types.ts", TYPES(columns)],
  ]);

const APP_MODULE = `import { Module } from "@nestjs/common";

@Module({ imports: [] })
export class AppModule {}
`;

const project = new Map([
  ["apps/api/src/app.module.ts", APP_MODULE],
  ["apps/api/src/workflows/workflows.module.ts", "export class WorkflowsModule {}\n"],
]);
const read = (path: string) => Promise.resolve(project.get(path));

/** What an add leaves in the result for an extension that asks for the people. */
function resultOf(lock: Record<string, unknown> = {}) {
  return {
    problems: [] as string[],
    warnings: [] as string[],
    changes: [{ path: LOCK_FILE, content: "{}" }] as { path: string; content: string | null }[],
    lock: {
      version: 10,
      extensions: { "acme--login": { apps: ["api"], people: [{ name: "email" }] } },
      ...lock,
    },
  } as unknown as InstallResult;
}

describe("writing the workflow New person at the first add (#2002)", () => {
  it("writes it once, in a module of the application, and says so in the lock", async () => {
    const result = resultOf();
    await writeNewPerson(
      result,
      ["acme--login"],
      branch(`{ email: "courriel", name: "pseudo" }`),
      read,
    );
    expect(result.problems).toEqual([]);
    const paths = result.changes.map((change) => change.path).toSorted();
    expect(paths).toEqual(
      [
        LOCK_FILE,
        "apps/api/src/app.module.ts",
        "apps/api/src/people/people.module.ts",
        "apps/api/src/people/workflows/new-person.workflow.ts",
      ].toSorted(),
    );
    const text = result.changes.find((change) => change.path.endsWith(".workflow.ts"))?.content;
    expect(text).toContain(".values({ courriel: input.email, pseudo: input.name })");
    expect(text).toContain("clientsTable");
    expect(result.lock.newPerson).toEqual({
      file: "apps/api/src/people/workflows/new-person.workflow.ts",
    });
    // The lock file of the commit says it too: the next add would write it over the project's own.
    const saved = result.changes.find((change) => change.path === LOCK_FILE)?.content;
    expect(JSON.parse(saved ?? "{}")).toMatchObject({
      version: 12,
      newPerson: result.lock.newPerson,
    });
  });

  it("does not write it a second time, nor over the project's own", async () => {
    const result = resultOf({ newPerson: { file: "apps/api/src/people/x.workflow.ts" } });
    await writeNewPerson(
      result,
      ["acme--login"],
      branch(`{ email: "courriel", name: "pseudo" }`),
      read,
    );
    expect(result.changes).toEqual([{ path: LOCK_FILE, content: "{}" }]);
  });

  it("refuses the add, naming the field, when the table has no column for it", async () => {
    const result = resultOf();
    await writeNewPerson(result, ["acme--login"], branch(`{}`), read);
    expect(result.problems).toEqual([
      expect.stringMatching(/clients has no column for email, which every way to sign in sends/),
    ]);
    expect(result.changes).toEqual([{ path: LOCK_FILE, content: "{}" }]);
  });

  it("writes nothing, and needs no e-mail column, for an extension that asks for no e-mail (#2303)", async () => {
    const result = resultOf({
      extensions: { "acme--roles": { apps: ["api"], people: [] } },
    });
    await writeNewPerson(result, ["acme--roles"], branch(`{}`), read);
    expect(result.problems).toEqual([]);
    expect(result.changes).toEqual([{ path: LOCK_FILE, content: "{}" }]);
    expect(result.lock.newPerson).toBeUndefined();
  });

  it("writes nothing when no extension asks for the people", async () => {
    const result = resultOf({ extensions: { other: { apps: ["api"] } } });
    await writeNewPerson(result, ["other"], branch(`{ email: "courriel", name: "pseudo" }`), read);
    expect(result.changes).toEqual([{ path: LOCK_FILE, content: "{}" }]);
    expect(result.problems).toEqual([]);
  });
});

describe("refusing a field the workflow New person does not take (#2002)", () => {
  const sender = (fields: string) => ({
    path: "packages/acme--login/src/sign-up.ts",
    content: `await engine.callWorkflow("new-person", { ${fields} }, { tx });`,
  });

  it("names the field and the file an extension sends that the workflow lacks", async () => {
    const result = resultOf();
    result.changes.push(sender("email, name, avatar"));
    await refuseUnknownFields(result, read);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain("avatar");
    expect(result.problems[0]).toContain("packages/acme--login/src/sign-up.ts");
  });

  it("takes the fields of the workflow as the project left it", async () => {
    const result = resultOf({ newPerson: { file: "apps/api/src/people/new-person.workflow.ts" } });
    result.changes.push(sender("email, avatar"));
    const own = `@Workflow({ input: z.object({ email: z.string(), avatar: z.string() }) })`;
    await refuseUnknownFields(result, (path) =>
      Promise.resolve(path.endsWith("new-person.workflow.ts") ? own : undefined),
    );
    expect(result.problems).toEqual([]);
  });

  it("says nothing of the common fields, or of a call whose input is not a literal", async () => {
    const result = resultOf();
    result.changes.push(sender("email, name"), {
      path: "packages/acme--login/src/other.ts",
      content: `engine.callWorkflow("new-person", input);`,
    });
    await refuseUnknownFields(result, read);
    expect(result.problems).toEqual([]);
  });
});

describe("the workflow written is read by the editor (#2002)", () => {
  it("reads as one insert whose values name the columns it fills, so that a required column left out is marked on its block", async () => {
    const result = resultOf();
    await writeNewPerson(result, ["acme--login"], branch(`{ email: "courriel" }`), read);
    const workflow = result.changes.find((change) => change.path.endsWith(".workflow.ts"));
    const indexed = readFile(workflow?.path ?? "", workflow?.content ?? "");
    const step = indexed.elements.flatMap((element) =>
      element.kind === "workflow" ? (element.outline ?? []) : [],
    )[0];
    expect(step).toMatchObject({
      kind: "step",
      database: {
        operation: "insert",
        values: { fields: [{ name: "courriel" }, { name: "pseudo" }] },
      },
    });
  });
});
