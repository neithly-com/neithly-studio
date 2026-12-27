import { describe, expect, it } from "vitest";

import { planInstall } from "./apply";
import { buildPlans } from "./build";
import { extensionSchema } from "./extension";

const SCHEMA = "packages/db/src/schema.ts";
const FILES: Record<string, string> = {
  "src/users.table.ts": `import { table } from "@neithly-com/sdk/table";\n\nexport const users = table("users", {});\n`,
};

/** A project that has a database and no table yet, as the generator writes it. */
const PROJECT: Record<string, string> = {
  "pnpm-workspace.yaml": "catalog:\n  drizzle-orm: 1.0.0-rc.5\n  zod: ^4.6.7\n",
  "apps/api/package.json": `{ "name": "api" }\n`,
  "apps/api/src/app.module.ts": `import { Module } from "@nestjs/common";\n\n@Module({ imports: [] })\nexport class AppModule {}\n`,
  [SCHEMA]: "// The tables of the project.\nexport {};\n",
  "packages/db/package.json": `{ "name": "@repo/db" }\n`,
};

function schemaAfterInstall() {
  const id = "ada/people";
  const result = planInstall({
    extension: extensionSchema.parse({
      manifest: 2,
      kind: "module",
      id,
      name: id,
      version: "1.0.0",
      targets: ["nestjs"],
    }),
    plan: buildPlans({ id, targets: ["nestjs"] }, FILES).plans[0]!.plan,
    settings: {},
    apps: [{ folder: "api", kind: "nestjs" }],
    source: { repository: id, folder: "", commit: "c".repeat(40) },
    extensionFile: (path) => FILES[path],
    projectFile: (path) => PROJECT[path],
    sdkFiles: [],
  });
  return result.changes.find((change) => change.path === SCHEMA)?.content;
}

describe("the schema of a project that had no table", () => {
  it("loses its empty export when the first table comes, which the lint of the project refuses", () => {
    expect(schemaAfterInstall()).toBe(
      `// The tables of the project.\nexport * from "./extensions";\n`,
    );
  });
});
