import { describe, expect, it } from "vitest";

import { secretColumnsOf, secretTablesOf } from "./secret-columns";

const locked = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  version: "1.0.0",
  settings: {},
  plan: "p",
  apps: ["api"],
  source: { repository: "r", folder: "f", commit: "c" },
  files: [],
  tables: [{ name: "basic_auth_users", file: "src/users.table.ts" }],
  env: [],
  routes: [],
  providers: [],
  nodes: [],
  overrides: {},
  ...extra,
});
const lockOf = (extensions: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ version: 1, extensions, ...extra });

describe("the secret columns of a project", () => {
  it("come from the manifest, as the lock recorded them", () => {
    const lock = lockOf({
      "other-module": locked("someone/other-module", {
        secretColumns: { "src/users.table.ts": ["apiToken"] },
      }),
    });
    expect(secretTablesOf(lock)).toEqual([
      { path: "packages/other-module/src/users.table.ts", keys: ["apiToken"] },
    ]);
  });

  it("are known for Basic Auth when the lock was written before the manifest said them", () => {
    const lock = lockOf({ "basic-auth": locked("neithly-com/basic-auth") });
    expect(secretTablesOf(lock)).toEqual([
      { path: "packages/basic-auth/src/users.table.ts", keys: ["passwordHash"] },
    ]);
  });

  it("follow a module removed with its data kept", () => {
    const lock = lockOf(
      {},
      {
        kept: {
          "basic-auth": { tables: [{ name: "basic_auth_users", file: "src/users.table.ts" }] },
        },
      },
    );
    expect(secretTablesOf(lock)).toEqual([
      { path: "packages/db/src/kept/basic-auth/users.table.ts", keys: ["passwordHash"] },
    ]);
  });

  it("are found in a lock from before the fields it has now", () => {
    const old = JSON.stringify({
      version: 1,
      extensions: {
        "basic-auth": {
          id: "nocode-platform/basic-auth",
          tables: [{ name: "basic_auth_users", file: "src/users.table.ts" }],
          apps: ["api"],
        },
      },
    });
    expect(secretTablesOf(old)).toEqual([
      { path: "packages/basic-auth/src/users.table.ts", keys: ["passwordHash"] },
    ]);
    expect(secretTablesOf("{}")).toEqual([]);
    expect(() => secretTablesOf("[1]")).toThrow(/expected object/i);
  });

  it("stay known for a module removed, as its manifest said them", () => {
    const lock = lockOf(
      {},
      {
        kept: {
          "someone--sessions": {
            tables: [{ name: "sessions", file: "src/sessions.table.ts" }],
            secretColumns: { "src/sessions.table.ts": ["token"] },
          },
        },
      },
    );
    expect(secretTablesOf(lock)).toEqual([
      { path: "packages/db/src/kept/someone--sessions/sessions.table.ts", keys: ["token"] },
    ]);
  });

  it("name nothing for a module with no secret", () => {
    expect(secretTablesOf(lockOf({ github: locked("neithly-com/github-auth") }))).toEqual([]);
  });

  it("have the name the file gives them, renamed or wrapped in privateColumn", () => {
    const file = `export const users = defineTable(
  snakeCase.table("members", {
    id: uuid().primaryKey(),
    passwordHash: privateColumn(text("pwd").notNull()),
  }),
);`;
    expect(secretColumnsOf(file, ["passwordHash"])).toEqual({ table: "members", columns: ["pwd"] });
    expect(secretColumnsOf("export const x = 1;", ["passwordHash"])).toBeUndefined();
  });
});
