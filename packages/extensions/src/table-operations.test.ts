import { describe, expect, it } from "vitest";

import { type InstallInput, LOCK_FILE, planInstall, planRemove, readLock } from "./apply";
import { buildPlans } from "./build";
import { extensionSchema } from "./extension";
import { permissionProblems } from "./permissions";
import { planSchema, problemsOfPlan } from "./plan";
import { blocked, email, FILES } from "./table-needs.fixture";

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
