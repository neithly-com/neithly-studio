import { ConflictException } from "@nestjs/common";
import type { ExtensionStore } from "@repo/extensions/store";
import { describe, expect, it } from "vitest";

import { BranchChanges } from "#src/extensions/branch-changes";
import { TableTypesService } from "#src/extensions/table-types.service";
import type { BranchCommits } from "#src/projects/branches/branch-commits.service";
import type { DraftsService } from "#src/projects/branches/drafts.service";
import type { ExecutorClient } from "#src/projects/repository/executor-client";
import type { RepositoryService } from "#src/projects/repository/repository.service";

const TYPES = "packages/db/src/table-types.ts";
const CLIENTS = "packages/db/src/tables/clients.table.ts";
const email = { name: "email", label: "E-mail", kind: "text", unique: true, ignoreCase: true };
const login = {
  id: "acme/login",
  version: "1.0.0",
  source: { repository: "acme/login", folder: "", commit: "c".repeat(40) },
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
};
const PROJECT: Record<string, string> = {
  "neithly-studio.extensions.json": JSON.stringify({
    version: 9,
    extensions: { "acme--login": login },
  }),
  "packages/db/src/schema.ts": `export * from "./tables/clients.table";
export * from "./tables/teams.table";
`,
  [CLIENTS]: `import { integer, snakeCase, text, uuid } from "drizzle-orm/pg-core";

export const clientsTable = snakeCase.table("clients", {
  id: uuid().primaryKey(),
  courriel: text().notNull(),
  prenom: text(),
  age: integer(),
});
`,
  "packages/db/src/tables/teams.table.ts": `import { snakeCase, uuid } from "drizzle-orm/pg-core";

export const teamsTable = snakeCase.table("teams", { id: uuid().primaryKey() });
`,
};
const people = {
  type: "users",
  table: { name: "clients" },
  name: ["prenom"],
  columns: { "acme--login": { email: { column: "courriel" } } },
};

/** The service on a branch, whose drafts are its files from then on. */
function service(files: Record<string, string> = { ...PROJECT }) {
  /** What another person saved while a change was worked out. */
  const since: Record<string, string> = {};
  const drafts = {
    shown: async () => ({
      head: "h",
      read: async (path: string) =>
        path in files
          ? { content: files[path], base: "h", baseSha: "s", previous: null }
          : undefined,
    }),
    saveMany: async (
      _: string,
      input: { drafts: { path: string; content: string; previous?: string | null }[] },
    ) => {
      for (const { path, content, previous } of input.drafts) {
        // As the server does (#1709): a draft saved since it was read refuses them all.
        if (since[path] !== undefined && previous !== since[path]) throw new Error("saved since");
        files[path] = content;
      }
    },
  } as unknown as DraftsService;
  const repositories = {
    format: async (_: string, { content }: { content: string }) => ({ content }),
  } as unknown as RepositoryService;
  const protectedBranches = {
    refuseProtected: async (_: string, branch: string) => {
      if (branch === "production") throw new Error("protected");
    },
  } as unknown as BranchCommits;
  const types = new TableTypesService(
    { find: () => ({ extension: { name: "Login" } }) } as unknown as ExtensionStore,
    { fileList: async () => ({ paths: Object.keys(files) }) } as unknown as ExecutorClient,
    drafts,
    protectedBranches,
    new BranchChanges(repositories, drafts),
  );
  return { types, files, since };
}

describe("the types of the tables of a branch (ADR 0100)", () => {
  it("are read with who asks what, that of the people even when no one asks", async () => {
    const { types } = await service().types.read("p", "main");
    expect(types).toMatchObject([
      { type: "users", asked: [{ extension: { key: "acme--login", name: "Login" } }], tables: [] },
    ]);
    const alone = service({ [CLIENTS]: PROJECT[CLIENTS]! });
    expect((await alone.types.read("p", "main")).types).toMatchObject([
      { type: "users", asked: [], tables: [] },
    ]);
  });

  it("are refused, never given as none, when their file is written another way", async () => {
    const { types } = service({ ...PROJECT, [TYPES]: "export default buildTypes();\n" });
    const error = await types.read("p", "main").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({
      problem: "table_types_unread",
      said: [{ message: { code: "typesUnread", path: TYPES } }],
    });
  });

  it("are given, changed and taken off in the drafts", async () => {
    const { types, files } = service();
    const given = await types.set("p", { branch: "main", match: people });
    // The address has to be unique for the extension to find a person by it.
    expect(given.files).toEqual([TYPES, CLIENTS].toSorted());
    const tablesNow = async () => (await types.read("p", "main")).types[0]!.tables;
    expect(await tablesNow()).toEqual([
      {
        table: "clients",
        id: "id",
        name: ["prenom"],
        columns: { "acme--login": { email: "courriel" } },
      },
    ]);
    const unnamed = { type: "users", table: { name: "clients" }, name: [], columns: {} };
    await types.set("p", { branch: "main", match: unnamed });
    expect(await tablesNow()).toMatchObject([
      { name: [], columns: { "acme--login": { email: "courriel" } } },
    ]);
    const leaves = { type: "users", table: "clients" };
    expect((await types.set("p", { branch: "main", leaves })).files).toEqual([TYPES]);
    expect(await tablesNow()).toEqual([]);
    expect(files[CLIENTS]).toContain("courriel");
  });

  it("refuse, with the reason, what an extension could not work on, and write nothing", async () => {
    const { types, files } = service();
    const refusal = async (match: Parameters<typeof types.set>[1]["match"]) => {
      try {
        await types.set("p", { branch: "main", match });
      } catch (error) {
        if (!(error instanceof ConflictException)) throw error;
        expect(error.getResponse()).toMatchObject({ problem: "table_type_not_changed" });
        const { said } = error.getResponse() as { said: { message: { code: string } }[] };
        return said.map(({ message }) => message.code);
      }
      return undefined;
    };
    const wrong = { "acme--login": { email: { column: "age" } } };
    expect(await refusal({ ...people, columns: {} })).toEqual(["columnUnmatched"]);
    expect(await refusal({ ...people, columns: wrong })).toEqual(["columnKind"]);
    expect(await refusal({ ...people, type: "acme--teams:groups" })).toEqual(["typeUnknown"]);
    expect(files).toEqual(PROJECT);
    await types.set("p", { branch: "main", match: people });
    expect(await refusal({ ...people, table: { name: "teams" } })).toEqual(["typeTaken"]);
    await expect(types.set("p", { branch: "production", match: people })).rejects.toThrow(
      "protected",
    );
  });

  it("are left as they are when a draft they change was saved meanwhile", async () => {
    const { types, files, since } = service();
    since[CLIENTS] = "written by someone else";
    await expect(types.set("p", { branch: "main", match: people })).rejects.toThrow("saved since");
    expect(files[CLIENTS]).toBe(PROJECT[CLIENTS]);
  });
});
