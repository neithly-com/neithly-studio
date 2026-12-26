import { describe, expect, it } from "vitest";

import {
  type InstallInput,
  planInstall,
  planInstallSet,
  planRemove,
  planRemoveSet,
  readLock,
} from "./apply";
import { removalSet } from "./dependencies";
import { extensionSchema } from "./extension";
import { planSchema } from "./plan";

/** Extensions that know each other (ADR 0091), installed together or one by one. */
const APP_MODULE = `import { Module } from "@nestjs/common";

@Module({
imports: [],
})
export class AppModule {}`;

const PROJECT: Record<string, string> = {
  "pnpm-workspace.yaml": `packages:\n  - apps/*\n  - packages/*\n\ncatalog:\n  "@nestjs/common": ^12.3.2\n  zod: ^4.6.7\n`,
  "apps/api/package.json": `${JSON.stringify({ name: "api", dependencies: { zod: "catalog:" } }, null, 2)}\n`,
  "apps/api/src/app.module.ts": APP_MODULE,
  "apps/api/.env.example": "PORT=3000\n",
};

const module = (id: string, version: string, relations: object = {}) =>
  extensionSchema.parse({
    manifest: 2,
    kind: "module",
    id,
    name: id.split("/")[1],
    version,
    targets: ["nestjs"],
    ...relations,
  });

const plan = (file: string) =>
  planSchema.parse({ plan: 1, settings: {}, operations: [{ op: "files", paths: [file] }] });

const basicAuth = (version = "1.2.0", provides: string[] = ["auth.user@1"]) =>
  module("neithly-com/basic-auth", version, { provides });
const permissions = module("neithly-com/permissions", "1.0.0", {
  requires: [{ capability: "auth.user@1" }],
});
const scope = module("neithly-com/scope", "1.0.0", {
  requires: [{ extension: "neithly-com/permissions", range: "^1.0.0" }],
});

const FILES: Record<string, string> = { "src/a.ts": "export const a = 1;\n" };

function input(
  extension: ReturnType<typeof module>,
  project: Record<string, string>,
  more: Partial<InstallInput> = {},
): InstallInput {
  return {
    extension,
    plan: plan("src/a.ts"),
    settings: {},
    apps: [{ folder: "api", kind: "nestjs" }],
    source: { repository: extension.id, folder: "", commit: "c".repeat(40) },
    extensionFile: (path) => FILES[path],
    projectFile: (path) => project[path],
    sdkFiles: [{ path: "package.json", content: "{}\n" }],
    ...more,
  };
}

function applied(
  project: Record<string, string>,
  changes: { path: string; content: string | null }[],
) {
  const next = { ...project };
  for (const change of changes) {
    if (change.content === null) delete next[change.path];
    else next[change.path] = change.content;
  }
  return next;
}

describe("installing extensions together", () => {
  it("writes the giver and the extension that needs it as one set, the lock once", () => {
    const result = planInstallSet([
      input(basicAuth(), PROJECT, { reason: "dependency" }),
      input(permissions, PROJECT),
    ]);
    expect(result.problems).toEqual([]);
    const after = applied(PROJECT, result.changes);
    expect(after["packages/neithly-com--basic-auth/src/a.ts"]).toBeDefined();
    expect(after["packages/neithly-com--permissions/src/a.ts"]).toBeDefined();
    const lock = JSON.parse(after["neithly-studio.extensions.json"]!);
    expect(lock.version).toBe(3);
    expect(lock.extensions["neithly-com--basic-auth"]).toMatchObject({
      reason: "dependency",
      provides: ["auth.user@1"],
    });
    expect(lock.extensions["neithly-com--permissions"].requires).toEqual([
      { capability: "auth.user@1" },
    ]);
    // The lock file is written once, whole.
    expect(
      result.changes.filter((change) => change.path === "neithly-studio.extensions.json"),
    ).toHaveLength(1);
  });

  it("refuses the extension alone when nothing gives what it needs, and writes nothing", () => {
    const result = planInstall(input(permissions, PROJECT));
    expect(result.problems.join()).toMatch(
      /needs auth.user@1, which no extension of the project gives/,
    );
  });

  it("writes nothing when one of the set cannot be installed", () => {
    const wrong = { ...input(basicAuth(), PROJECT), apps: [{ folder: "api", kind: "vite" }] };
    const result = planInstallSet([wrong, input(permissions, PROJECT)]);
    expect(result.problems.length).toBeGreaterThan(0);
    expect(result.changes).toEqual([]);
  });

  it("refuses an update of what others need that no longer gives it", () => {
    const first = planInstallSet([input(basicAuth(), PROJECT), input(permissions, PROJECT)]);
    const project = applied(PROJECT, first.changes);
    const update = planInstall(input(basicAuth("2.0.0", []), project));
    expect(update.problems.join()).toMatch(/neithly-com\/permissions needs auth.user@1/);
    // Updated together with a release of the other that no longer asks for it, it goes through.
    const permissions2 = module("neithly-com/permissions", "1.1.0");
    const together = planInstallSet([
      input(basicAuth("2.0.0", []), project),
      input(permissions2, project),
    ]);
    expect(together.problems).toEqual([]);
  });

  it("refuses two that refuse each other, unless the person set the reason aside", () => {
    const rival = module("acme-corp/auth", "1.0.0", {
      conflicts: [
        {
          extension: "neithly-com/basic-auth",
          reason: { en: "Same users table", fr: "Même table d'utilisateurs" },
        },
      ],
    });
    const first = planInstallSet([input(basicAuth(), PROJECT)]);
    const project = applied(PROJECT, first.changes);
    const refused = planInstallSet([input(rival, project)]);
    expect(refused.problems.join()).toMatch(
      /cannot live with neithly-com\/basic-auth: Same users table/,
    );
    const allowed = planInstallSet([input(rival, project)], { allowDeclared: true });
    expect(allowed.problems).toEqual([]);
  });
});

describe("removing extensions that others need", () => {
  const set = planInstallSet([
    input(basicAuth(), PROJECT),
    input(permissions, PROJECT),
    input(scope, PROJECT),
  ]);
  const project = applied(PROJECT, set.changes);

  it("refuses to remove what another needs, and names it", () => {
    expect(set.problems).toEqual([]);
    const result = planRemove({
      slug: "neithly-com--permissions",
      deleteTables: false,
      projectFile: (path) => project[path],
      sdkFiles: [],
    });
    expect(result.problems.join()).toMatch(
      /neithly-com--scope needs neithly-com--permissions: remove it first, or together/,
    );
    expect(result.changes).toEqual([]);
  });

  it("removes them together, the ones that need first, and leaves a lock that holds", () => {
    const lock = readLock(project["neithly-studio.extensions.json"]);
    const order = removalSet(lock, "neithly-com--permissions");
    expect(order).toEqual(["neithly-com--scope", "neithly-com--permissions"]);
    const result = planRemoveSet(
      order.map((slug) => ({
        slug,
        deleteTables: false,
        projectFile: (path: string) => project[path],
        sdkFiles: [],
      })),
    );
    expect(result.problems).toEqual([]);
    const after = applied(project, result.changes);
    expect(Object.keys(readLock(after["neithly-studio.extensions.json"]).extensions)).toEqual([
      "neithly-com--basic-auth",
    ]);
    expect(after["packages/neithly-com--scope/src/a.ts"]).toBeUndefined();
  });

  it("lets a giver go when another extension gives the same capability", () => {
    const github = module("neithly-com/github-auth", "1.2.0", { provides: ["auth.user@1"] });
    const both = planInstallSet([
      input(basicAuth(), PROJECT),
      input(github, PROJECT),
      input(permissions, PROJECT),
    ]);
    const bothProject = applied(PROJECT, both.changes);
    const result = planRemove({
      slug: "neithly-com--basic-auth",
      deleteTables: false,
      projectFile: (path) => bothProject[path],
      sdkFiles: [],
    });
    expect(result.problems).toEqual([]);
  });
});

describe("removing the packages an extension brought (#1562)", () => {
  const withPackage = (id: string, name: string) => {
    const manifest = module(id, "1.0.0");
    const slug = id.replace("/", "--");
    return {
      slug,
      extension: manifest,
      plan: planSchema.parse({
        plan: 1,
        settings: {},
        operations: [
          { op: "files", paths: ["src/a.ts"] },
          { op: "dependency", catalog: { [name]: "^1.0.0" } },
        ],
      }),
    };
  };
  const installed = (...names: [string, string][]) => {
    const inputs = names.map(([id, name]) => {
      const each = withPackage(id, name);
      return input(each.extension, PROJECT, { plan: each.plan });
    });
    const set = planInstallSet(inputs);
    expect(set.problems).toEqual([]);
    return applied(PROJECT, set.changes);
  };
  const dependenciesOfApp = (files: Record<string, string>) =>
    Object.keys(JSON.parse(files["apps/api/package.json"]!).dependencies);

  it("takes the packages only it brought out of the application, and keeps zod", () => {
    const project = installed(["acme/pdf", "pdf-lib"]);
    expect(dependenciesOfApp(project)).toContain("pdf-lib");
    const result = planRemove({
      slug: "acme--pdf",
      deleteTables: false,
      projectFile: (path) => project[path],
      sdkFiles: [],
      imported: (_app, name) => name === "zod",
    });
    expect(result.problems).toEqual([]);
    const after = applied(project, result.changes);
    expect(dependenciesOfApp(after)).not.toContain("pdf-lib");
    expect(dependenciesOfApp(after)).toContain("zod");
    expect(result.warnings.join()).toMatch(/apps\/api still imports zod/);
  });

  it("keeps a package that the code of the application still imports, and says so", () => {
    const project = installed(["acme/pdf", "pdf-lib"]);
    const result = planRemove({
      slug: "acme--pdf",
      deleteTables: false,
      projectFile: (path) => project[path],
      sdkFiles: [],
      imported: () => true,
    });
    expect(dependenciesOfApp(applied(project, result.changes))).toContain("pdf-lib");
    expect(result.warnings.join()).toMatch(/apps\/api still imports pdf-lib/);
  });

  it("keeps a package that another extension of the application also brought", () => {
    const project = installed(["acme/pdf", "pdf-lib"], ["acme/invoice", "pdf-lib"]);
    const result = planRemove({
      slug: "acme--pdf",
      deleteTables: false,
      projectFile: (path) => project[path],
      sdkFiles: [],
      imported: () => false,
    });
    expect(dependenciesOfApp(applied(project, result.changes))).toContain("pdf-lib");
    const both = planRemoveSet(
      ["acme--invoice", "acme--pdf"].map((slug) => ({
        slug,
        deleteTables: false,
        projectFile: (path: string) => project[path],
        sdkFiles: [],
        imported: () => false,
      })),
    );
    expect(dependenciesOfApp(applied(project, both.changes))).not.toContain("pdf-lib");
  });
});
