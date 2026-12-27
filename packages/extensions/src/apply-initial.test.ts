import { describe, expect, it } from "vitest";

import { type InstallInput, planInstall } from "./apply";
import { extensionSchema } from "./extension";
import { planSchema } from "./plan";

// What a choice made in the add dialog starts a data file with (ADR 0112): written when the
// extension is added, never again, since the file is the person's after that.

const PROJECT: Record<string, string> = {
  "pnpm-workspace.yaml": `packages:\n  - apps/*\n  - packages/*\n\ncatalog:\n  zod: ^4.6.7\n`,
  "apps/api/package.json": `${JSON.stringify({ name: "api", dependencies: { zod: "catalog:" } })}\n`,
  "apps/api/src/app.module.ts": `import { Module } from "@nestjs/common";\n\n@Module({ imports: [] })\nexport class AppModule {}\n`,
  "apps/api/.env.example": "PORT=3000\n",
};
const SHIPPED = `${JSON.stringify({ version: 1, groups: { source: "none" } }, null, 2)}\n`;
const FILES: Record<string, string> = { "data/scope.json": SHIPPED };
const SCOPE = "packages/acme--scope/data/scope.json";

const extensionOf = (version: string) =>
  extensionSchema.parse({
    manifest: 2,
    kind: "module",
    id: "acme/scope",
    name: "Scope",
    version,
    targets: ["nestjs"],
  });
const extension = extensionOf("1.0.0");
const planOf = (operations: object[]) =>
  planSchema.parse({
    plan: 1,
    settings: {},
    operations: [{ op: "files", paths: ["data/scope.json"] }, ...operations],
  });
const setTable = { op: "set", file: "data/scope.json", values: { "groups.source": "table" } };

function install(
  plan: ReturnType<typeof planOf>,
  project = PROJECT,
  more: Partial<InstallInput> = {},
) {
  return planInstall({
    extension,
    plan,
    settings: {},
    apps: [{ folder: "api", kind: "nestjs" }],
    source: { repository: "acme/scope", folder: "", commit: "c".repeat(40) },
    extensionFile: (path) => FILES[path],
    projectFile: (path) => project[path],
    sdkFiles: [{ path: "src/index.ts", content: "export {};\n" }],
    ...more,
  });
}

const written = (result: { changes: { path: string; content: string | null }[] }) =>
  result.changes.find((change) => change.path === SCOPE)?.content;

describe("values a plan starts a data file with", () => {
  it("writes them into the file at the first install, and the preview shows the file so", () => {
    const result = install(planOf([setTable]));
    expect(result.problems).toEqual([]);
    expect(JSON.parse(written(result) ?? "{}")).toEqual({
      version: 1,
      groups: { source: "table" },
    });
  });

  it("leaves the file as the package has it when the plan sets nothing", () => {
    expect(written(install(planOf([])))).toBe(SHIPPED);
  });

  it("does not write them again at an update, which keeps what the person changed", () => {
    const first = install(planOf([setTable]));
    const project = Object.fromEntries([
      ...Object.entries(PROJECT),
      ...first.changes.flatMap(({ path, content }) => (content === null ? [] : [[path, content]])),
    ]);
    const edited = {
      ...project,
      [SCOPE]: `${JSON.stringify({ version: 1, groups: { source: "column" } }, null, 2)}\n`,
    };
    // The new version ships one more key in the file, so the update has a file to merge.
    const next = `${JSON.stringify({ version: 1, groups: { source: "none" }, more: true }, null, 2)}\n`;
    const update = install(planOf([setTable]), edited, {
      extension: extensionOf("1.0.1"),
      extensionFile: (path) => (path === "data/scope.json" ? next : undefined),
      baseFile: (path) => FILES[path],
    });
    expect(update.problems).toEqual([]);
    // The values of the first install are not written again: the file is the person's.
    expect(written(update)).toBe(next);
    expect(update.merges.map(({ path }) => path)).toEqual([SCOPE]);
  });

  it("says a file that cannot take the values", () => {
    FILES["data/scope.json"] = "not json";
    try {
      const result = install(planOf([setTable]));
      expect(result.problems.join(" ")).toContain("is not a JSON object");
    } finally {
      FILES["data/scope.json"] = SHIPPED;
    }
  });
});
