import type { Db } from "@repo/db";
import { describe, expect, it, vi } from "vitest";

import { SecretColumnsService } from "#src/projects/environments/secret-columns.service";
import { type ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";

const params = { projectId: "p", environmentId: "e" };

const USERS = `export const basicAuthUsers = defineTable(
  snakeCase.table("basic_auth_users", {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull().unique(),
    passwordHash: text().notNull(),
  }),
);
`;

function setup(
  files: Record<string, string>,
  environment: { branch: string | null; deployedByTool: boolean } = {
    branch: "release",
    deployedByTool: false,
  },
) {
  const db = {
    select: () => ({ from: () => ({ where: async () => [environment] }) }),
  } as unknown as Db;
  const file = vi.fn(async (_project: string, branch: string, path: string) => {
    const content = files[`${branch}:${path}`];
    if (content === undefined) throw new ExecutorError(404, "not_found", `No file ${path}`);
    return { content };
  });
  return new SecretColumnsService(db, { file, configured: true } as unknown as ExecutorClient);
}

const lockOf = (extension: Record<string, unknown>) =>
  JSON.stringify({ version: 1, extensions: { "basic-auth": extension } });

describe("the secret columns of an environment", () => {
  it("name the password hash of a Basic Auth added before its manifest said so", async () => {
    // A lock of an older tool: no secretColumns, and fields the current schema asks for are missing.
    const service = setup({
      "release:neithly-studio.extensions.json": lockOf({
        id: "neithly-com/basic-auth",
        tables: [{ name: "basic_auth_users", file: "src/users.table.ts" }],
      }),
      "release:packages/basic-auth/src/users.table.ts": USERS,
    });

    expect(await service.of(params)).toEqual(
      new Map([["basic_auth_users", new Set(["password_hash"])]]),
    );
  });

  it("follow the name a person gave the column, and the lock of a project made before the rename", async () => {
    const service = setup({
      "release:nocode.extensions.json": lockOf({
        id: "neithly-com/basic-auth",
        tables: [{ name: "members", file: "src/users.table.ts" }],
      }),
      "release:packages/basic-auth/src/users.table.ts": USERS.replace(
        "basic_auth_users",
        "members",
      ).replace("passwordHash: text()", 'passwordHash: privateColumn(text("pwd"))'),
    });

    expect(await service.of(params)).toEqual(new Map([["members", new Set(["pwd"])]]));
  });

  it("take the columns the manifest of any module named, as the lock recorded them", async () => {
    const service = setup({
      "release:neithly-studio.extensions.json": lockOf({
        id: "someone/sessions",
        tables: [{ name: "basic_auth_users", file: "src/users.table.ts" }],
        secretColumns: { "src/users.table.ts": ["email"] },
      }),
      "release:packages/basic-auth/src/users.table.ts": USERS,
    });

    expect(await service.of(params)).toEqual(new Map([["basic_auth_users", new Set(["email"])]]));
  });

  it("name nothing for a project with no lock, or no branch", async () => {
    expect((await setup({}).of(params)).size).toBe(0);
    expect((await setup({}, { branch: null, deployedByTool: false }).of(params)).size).toBe(0);
  });

  it("name nothing, and read nothing, for a tool with no executor", async () => {
    const db = { select: () => ({ from: () => ({ where: async () => [{ branch: "release" }] }) }) };
    const file = vi.fn();
    const service = new SecretColumnsService(
      db as unknown as Db,
      { file, configured: false } as unknown as ExecutorClient,
    );
    expect((await service.of(params)).size).toBe(0);
    expect(file).not.toHaveBeenCalled();
  });

  it("refuse the rows when what protects a column cannot be read", async () => {
    const lock = lockOf({
      id: "neithly-com/basic-auth",
      tables: [{ name: "basic_auth_users", file: "src/users.table.ts" }],
    });
    const broken: Record<string, string>[] = [
      { "release:neithly-studio.extensions.json": "{ not json" },
      // The table file is gone, or no longer declares the column.
      { "release:neithly-studio.extensions.json": lock },
      {
        "release:neithly-studio.extensions.json": lock,
        "release:packages/basic-auth/src/users.table.ts": USERS.replace("passwordHash", "other"),
      },
      {
        "release:neithly-studio.extensions.json": lock,
        "release:packages/basic-auth/src/users.table.ts": "export const x = 1;",
      },
    ];
    for (const files of broken) {
      await expect(setup(files).of(params)).rejects.toMatchObject({ status: 503 });
    }
  });

  it("follow dev for an environment the tool deploys", async () => {
    const service = setup(
      {
        "dev:neithly-studio.extensions.json": lockOf({
          id: "neithly-com/basic-auth",
          tables: [{ name: "basic_auth_users", file: "src/users.table.ts" }],
        }),
        "dev:packages/basic-auth/src/users.table.ts": USERS,
      },
      { branch: null, deployedByTool: true },
    );

    expect((await service.of(params)).get("basic_auth_users")).toEqual(new Set(["password_hash"]));
  });
});
