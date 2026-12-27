import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runExtensionChecks } from "#src/extension-checks";

let work: string;
beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "checks-imports-"));
});
afterEach(() => rm(work, { recursive: true, force: true }));

async function put(path: string, text: string) {
  await mkdir(dirname(join(work, path)), { recursive: true });
  await writeFile(join(work, path), text);
}

const lock = JSON.stringify({
  version: 4,
  extensions: {
    perms: {
      id: "perms",
      version: "1.0.0",
      settings: {},
      plan: "default",
      apps: [],
      source: { repository: "neithly-com/x", folder: "perms", commit: "abc" },
      files: [],
      tables: [],
      env: [],
      routes: [],
      providers: [],
      nodes: [],
      overrides: {},
      checks: [{ file: "src/a.check.ts" }],
    },
  },
});

describe("a check imports files and packages written without extensions, as the extensions are", () => {
  it("runs a check that imports a sibling file and a workspace package by extensionless paths", async () => {
    await put("neithly-studio.extensions.json", lock);
    // What a project holds: the SDK is its source with extensionless imports, linked in node_modules.
    await put(
      "packages/extension-sdk/package.json",
      JSON.stringify({
        name: "@repo/extension-sdk",
        type: "module",
        exports: { ".": "./src/index.ts" },
      }),
    );
    await put("packages/extension-sdk/src/index.ts", `export * from "./check/define";\n`);
    await put(
      "packages/extension-sdk/src/check/define.ts",
      `export const defineCheck = (check: object) => ({ kind: "check", ...check });\n`,
    );
    await mkdir(join(work, "node_modules/@repo"), { recursive: true });
    await symlink(
      join(work, "packages/extension-sdk"),
      join(work, "node_modules/@repo/extension-sdk"),
    );
    await put("packages/perms/src/helper/index.ts", `export const said = "from the folder";\n`);
    await put("packages/perms/src/rules.ts", `export const rule = "from the file";\n`);
    await put(
      "packages/perms/src/a.check.ts",
      [
        `import { defineCheck } from "@repo/extension-sdk";`,
        `import { said } from "./helper";`,
        `import { rule } from "./rules";`,
        `export default defineCheck({ name: "x", run: async () => [{ file: "f", message: said + " " + rule }] });`,
      ].join("\n"),
    );
    const { problems } = await runExtensionChecks(work, {});
    expect(problems).toEqual([{ file: "f", message: "from the folder from the file" }]);
  });
});
