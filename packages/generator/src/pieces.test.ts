import { posix } from "node:path";

import { describe, expect, it } from "vitest";

import { filesWith, hasPath, type Piece, sharesOf, withNeeds } from "./pieces";
import { pieceFiles, projectFiles, starterFiles } from "./starter";

const pathsOf = (files: { path: string }[]) => files.map((file) => file.path);
const contentOf = (files: { path: string; content: string }[], path: string) =>
  files.find((file) => file.path === path)?.content;
const manifest = (files: { path: string; content: string }[], path = "package.json") =>
  JSON.parse(contentOf(files, path)!) as {
    scripts: Record<string, string>;
    dependencies: Record<string, string>;
  };

/** The files that `name`, imported by the file `from`, can be: a package is known by its own. */
function filesNamed(from: string, name: string) {
  const workspace = from.split("/").slice(0, 2).join("/");
  if (name.startsWith("@repo/")) {
    const folder = name.split("/")[1]!;
    return [`packages/${folder}/package.json`, `tooling/${folder}/package.json`];
  }
  const path = name.startsWith("#src/")
    ? `${workspace}/src/${name.slice("#src/".length)}`
    : posix.join(posix.dirname(from), name);
  return [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`];
}

const core = await projectFiles("Boutique", { pieces: [] });
const database = await projectFiles("Boutique", { pieces: ["database"] });
const api = [{ id: "api", port: 3000 }];
const alone = await projectFiles("Boutique", { pieces: [], apps: api });

describe("projectFiles", () => {
  it("is the core alone for a project with no piece", () => {
    expect(pathsOf(core).filter((path) => /^(apps|packages|docker|scripts)\//.test(path))).toEqual(
      [],
    );
    expect(pathsOf(core).filter((path) => path.startsWith("tooling/"))).toEqual(
      pathsOf(core).filter((path) => path.startsWith("tooling/tsconfig/")),
    );
    expect(Object.keys(manifest(core).scripts)).toEqual([
      "format",
      "format:check",
      "lint",
      "typecheck",
    ]);
    // oxlint fails on a folder that is not there.
    expect(manifest(core).scripts.lint).not.toContain("scripts");
  });

  it("takes from the catalog what its packages use, and nothing else", () => {
    const workspace = contentOf(core, "pnpm-workspace.yaml")!;
    for (const name of ["oxfmt", "oxlint", "turbo", "typescript"]) {
      expect(workspace).toMatch(new RegExp(`^  ${name}: `, "m"));
    }
    expect(workspace).not.toMatch(/nestjs|drizzle|bullmq|zod|permissions/);
    expect(contentOf(database, "pnpm-workspace.yaml")).toMatch(/^ {2}drizzle-orm: /m);
    expect(contentOf(database, "pnpm-workspace.yaml")).not.toMatch(/nestjs|bullmq|msgpackr/);
  });

  it("is the core, Postgres and packages/db with the database alone", () => {
    const paths = pathsOf(database);
    expect(paths).toContain("packages/db/src/client.ts");
    expect(paths).toContain("docker/compose.yaml");
    expect(paths).toContain("scripts/bootstrap.ts");
    expect(
      paths.filter((path) => /^(apps|packages\/(workflow|queue|logger))\//.test(path)),
    ).toEqual([]);
    expect(contentOf(database, "docker/compose.yaml")).not.toContain("valkey");
    expect(manifest(database, "packages/db/package.json").dependencies).not.toHaveProperty(
      "@repo/workflow",
    );
    expect(contentOf(database, "packages/db/src/schema.ts")).not.toContain("@repo/workflow");
    expect(contentOf(database, "packages/db/src/reset.ts")).not.toContain("wf.");
    // No API, so no key of an admin API.
    expect(contentOf(database, "scripts/bootstrap.ts")).not.toContain("ADMIN_API_KEY");
    // Nor a folder apps/, which reading would stop the bootstrap.
    expect(contentOf(database, "scripts/bootstrap.ts")).not.toContain('"apps"');
  });

  it("is the starter of today with an application", async () => {
    expect(
      await projectFiles("Boutique", {
        pieces: ["database", "engine"],
        apps: [{ id: "api", port: 3000 }],
      }),
    ).toEqual(await starterFiles("Boutique", "api"));
  });

  it("has the people who sign in only when asked, with the database they need", async () => {
    const without = await projectFiles("Boutique", { pieces: ["database"], apps: api });
    const users = await projectFiles("Boutique", { pieces: ["users"], apps: api });
    const added = pathsOf(users).filter((path) => !pathsOf(without).includes(path));
    expect(added.toSorted()).toEqual([
      "apps/api/src/admin/data/people.controller.ts",
      "apps/api/src/admin/data/people.test.ts",
      "apps/api/src/admin/data/person-extensions.controller.ts",
      "apps/api/src/admin/data/person-extensions.test.ts",
      "apps/api/src/apps/extension-users.ts",
      "apps/api/src/apps/project-people.test.ts",
      "apps/api/src/apps/user.guard.fixture.ts",
      "apps/api/src/apps/user.guard.test.ts",
      "apps/api/src/apps/user.guard.ts",
      "packages/db/src/roles.ts",
      "packages/db/src/tables/auth-users.table.ts",
    ]);
    expect(contentOf(users, "packages/db/src/schema.ts")).toContain("./tables/auth-users.table");
    expect(contentOf(users, "packages/db/src/index.ts")).toContain("./roles");
    expect(contentOf(users, "apps/api/src/app.module.ts")).toContain("UserAccessModule");
    expect(contentOf(without, "packages/db/src/index.ts")).not.toContain("roles");
    expect(contentOf(without, "apps/api/src/app.module.ts")).not.toContain("UserAccessModule");
    const starter = await starterFiles("Boutique", "api");
    expect(pathsOf(starter).filter((path) => /user\.guard|auth-users/.test(path))).toEqual([]);
  });

  // The piece goes to projects made before revision 26 too, whose `createAdmin` is not rewritten.
  it("hands the admin API no option an older one refuses, with the people who sign in", async () => {
    for (const pieces of [["users"], ["users", "engine"]] as const) {
      const files = await projectFiles("Boutique", { pieces: [...pieces], apps: api });
      const module = contentOf(files, "apps/api/src/admin/admin.module.ts");
      const [, options] = /create(?:Lean)?Admin\(([^]*?)\n    \},/.exec(module!) ?? [];
      expect(options).toContain("...PEOPLE,");
      expect(options).not.toContain("people:");
      // Nor does it bring a test that such a project fails.
      const features = files.filter(
        ({ path, content }) => path.endsWith(".test.ts") && /toContain\("people"\)/.test(content),
      );
      expect(features).toEqual([]);
      const without = await projectFiles("Boutique", {
        pieces: pieces.length > 1 ? ["database", "engine"] : ["database"],
        apps: api,
      });
      // Nor a change to a file it may have in an older form: the merge would refuse the piece.
      for (const same of [
        "apps/api/src/admin/admin.test.ts",
        "apps/api/src/admin/test-mode/test.controller.ts",
        "apps/api/src/admin/test-mode/test-mode.test.ts",
      ].filter((path) => pathsOf(files).includes(path))) {
        expect(contentOf(files, same)).toBe(contentOf(without, same));
      }
      // And only a project with the people says it has them.
      expect(contentOf(without, "apps/api/src/admin/admin.module.ts")).not.toContain("PEOPLE");
    }
  });

  it("refuses an API with no application, and a title that names nothing", async () => {
    expect(() => projectFiles("Boutique", { pieces: ["engine"] })).toThrow("say which");
    expect(() => projectFiles("!!!", { pieces: [] })).toThrow("use letters or digits");
  });

  it("is an API with no database, queue or workflow when it is alone", () => {
    const paths = pathsOf(alone);
    expect(paths).toContain("apps/api/src/admin/process/lean-admin.ts");
    expect(paths.filter((path) => /^packages\/(db|queue|workflow)\//.test(path))).toEqual([]);
    expect(paths.filter((path) => path.startsWith("docker/"))).toEqual([]);
    for (const file of [
      "database.ts",
      "database-errors.ts",
      "migrate.ts",
      "valkey.ts",
      "workflows/workflows.module.ts",
      "admin/data.ts",
      "admin/actions.controller.ts",
      "admin/test.controller.ts",
    ]) {
      expect(paths).not.toContain(`apps/api/src/${file}`);
    }
    const app = manifest(alone, "apps/api/package.json").dependencies;
    for (const name of ["@repo/db", "@repo/queue", "@repo/workflow", "drizzle-orm", "bullmq"]) {
      expect(app).not.toHaveProperty(name);
    }
    expect(contentOf(alone, "pnpm-workspace.yaml")).not.toMatch(/drizzle|bullmq|msgpackr/);
    expect(contentOf(alone, "apps/api/src/app.module.ts")).not.toMatch(
      /DatabaseModule|ValkeyModule|WorkflowsModule/,
    );
    expect(contentOf(alone, "apps/api/src/env.ts")).not.toMatch(/dbEnv|queueEnv/);
    expect(contentOf(alone, "apps/api/.env.example")).not.toMatch(/DATABASE_URL|VALKEY_URL/);
    // Nothing waits for migrations that no one writes.
    expect(contentOf(alone, "apps/api/turbo.jsonc")).not.toContain("db:migrate");
    // The bootstrap writes the .env files, and starts no container.
    expect(contentOf(alone, "scripts/bootstrap.ts")).not.toContain("docker compose");
    expect(Object.keys(manifest(alone).scripts)).not.toContain("infra:up");
  });

  it("is the API with a database, and no engine, when it has the database alone", async () => {
    const withDatabase = await projectFiles("Boutique", { pieces: ["database"], apps: api });
    const paths = pathsOf(withDatabase);
    expect(paths).toContain("packages/db/src/client.ts");
    expect(paths).toContain("apps/api/src/database.ts");
    expect(paths).toContain("apps/api/src/admin/data/data.controller.ts");
    expect(paths).not.toContain("apps/api/src/valkey.ts");
    expect(paths.filter((path) => /^packages\/(queue|workflow)\//.test(path))).toEqual([]);
    expect(contentOf(withDatabase, "packages/db/src/schema.ts")).not.toContain("@repo/workflow");
    expect(contentOf(withDatabase, "apps/api/src/app.module.ts")).toMatch(/DatabaseModule/);
    expect(contentOf(withDatabase, "apps/api/src/app.module.ts")).not.toMatch(/ValkeyModule/);
  });

  // What opens in development asks `pnpm dev` to say it is one (env.ts): never one without the other.
  it("says development in the dev script of an app with a database, added later too", async () => {
    const said = "--env-file development.env --env-file .env";
    const full = await starterFiles("Boutique", "shop");
    expect(manifest(full, "apps/shop/package.json").scripts.dev).toContain(said);
    expect(contentOf(full, "apps/shop/development.env")).toMatch(/^NODE_ENV=development$/m);

    expect(manifest(alone, "apps/api/package.json").scripts.dev).toBe(
      "nest start --watch --env-file .env",
    );
    expect(pathsOf(alone)).not.toContain("apps/api/development.env");
    const added = await pieceFiles("Boutique", "database", { pieces: ["api"], apps: api });
    expect(contentOf(added, "apps/api/src/env.ts")).toContain("openInDevelopment");
    expect(manifest(added, "apps/api/package.json").scripts.dev).toContain(said);
    expect(pathsOf(added)).toContain("apps/api/development.env");
  });

  it("imports no file that its pieces leave out", async () => {
    const withDatabase = await projectFiles("Boutique", { pieces: ["database"], apps: api });
    const full = await starterFiles("Boutique", "api");
    for (const files of [core, database, alone, withDatabase, full]) {
      const paths = new Set(pathsOf(files));
      const missing = files
        .filter(({ path }) => /\.tsx?$/.test(path))
        .flatMap(({ path, content }) =>
          [...content.matchAll(/^(?:import|export|\}).* from "((?:#src|@repo|\.\.?)\/[^"]+)";$/gm)]
            .map((match) => match[1]!)
            .filter((name) => !filesNamed(path, name).some((file) => paths.has(file)))
            .map((name) => `${path}: ${name}`),
        );
      expect(missing).toEqual([]);
    }
  });

  it("leaves no marker in what it writes", async () => {
    const full = await starterFiles("Boutique", "api");
    for (const files of [core, database, alone, full]) {
      expect(files.filter((file) => file.content.includes("piece:"))).toEqual([]);
    }
  });
});

describe("pieceFiles", () => {
  it("is the files the project lacks, and the shared ones with what they were", async () => {
    const files = await pieceFiles("Boutique", "database", { pieces: [] });
    const before = new Map(core.map((file) => [file.path, file.content]));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(file.before).toBe(before.get(file.path));
      expect(file.content).not.toBe(file.before);
    }
    const merged = new Map([...before, ...files.map((file) => [file.path, file.content] as const)]);
    expect(merged).toEqual(new Map(database.map((file) => [file.path, file.content])));
  });

  it("brings the pieces a piece needs, with the application that runs them", async () => {
    const api = [{ id: "shop", port: 3000 }];
    const files = await pieceFiles("Boutique", "engine", { pieces: [] }, api);
    expect(pathsOf(files)).toEqual(
      expect.arrayContaining([
        "apps/shop/package.json",
        "packages/db/package.json",
        "packages/workflow/package.json",
      ]),
    );
  });

  it("is nothing for a piece the project has", async () => {
    expect(await pieceFiles("Boutique", "database", { pieces: ["database"] })).toEqual([]);
  });
});

describe("the shares of the pieces", () => {
  const some = (...pieces: Piece[]) => new Set(pieces);

  it("keeps the blocks of the pieces there, and those of the pieces that are not", () => {
    const text = [
      "a",
      "# piece:engine",
      "b",
      "# end piece:engine",
      "# piece:!engine",
      "c",
      "# end piece:!engine",
      "# piece:api|database",
      "d",
      "# end piece:api|database",
      "e",
    ].join("\n");
    expect(sharesOf(text, some("engine"), "f")).toBe("a\nb\ne");
    expect(sharesOf(text, some("database"), "f")).toBe("a\nc\nd\ne");
  });

  it("drops a block in a dropped block, whatever it says", () => {
    const text = "// piece:api\n// piece:!engine\na\n// end piece:!engine\n// end piece:api\nb";
    expect(sharesOf(text, some(), "f")).toBe("b");
  });

  it("refuses a block left open, closed by another, or of an unknown piece", () => {
    expect(() => sharesOf("// piece:api\na", some(), "f.ts")).toThrow("f.ts:1");
    expect(() => sharesOf("// piece:api\n// end piece:engine", some(), "f.ts")).toThrow("f.ts:2");
    expect(() => sharesOf("// piece:web\n// end piece:web", some(), "f.ts")).toThrow("web");
  });

  it("reads a path by its folder, not by the start of its name", () => {
    expect(hasPath("packages/db/package.json", some())).toBe(false);
    expect(hasPath("packages/db-tools/package.json", some())).toBe(true);
  });

  it("gives the engine its API and its database, and the database nothing", () => {
    expect([...withNeeds(["engine"])].toSorted()).toEqual(["api", "database", "engine"]);
    expect([...withNeeds(["database"])]).toEqual(["database"]);
  });

  it("leaves the JSON of a full project as the base writes it", () => {
    const file = { path: "turbo.json", content: '{ "tasks": {} }' };
    expect(filesWith([file], some("api", "database", "engine"))).toEqual([file]);
  });
});

/** What the TypeScript of a project imports that the project does not hold. */
function missingImports(files: { path: string; content: string }[]) {
  const paths = new Set(files.map((file) => file.path));
  return files
    .filter((file) => file.path.endsWith(".ts"))
    .flatMap(({ path, content }) => {
      const app = /^apps\/[^/]+/.exec(path)?.[0];
      return [...content.matchAll(/^(?:import|export)\s[^;]*?from "([^"]+)"/gm)]
        .map((match) => match[1]!)
        .filter((name) => {
          if (name.startsWith("#src/")) return !paths.has(`${app}/src/${name.slice(5)}.ts`);
          const local = /^@repo\/([^/]+)/.exec(name)?.[1];
          if (local === undefined) return false;
          return ![`packages/${local}`, `tooling/${local}`].some((folder) =>
            paths.has(`${folder}/package.json`),
          );
        })
        .map((name) => `${path} imports ${name}`);
    });
}

describe("what a project imports", () => {
  it.each([
    ["an API alone", [] as Piece[]],
    ["an API with a database", ["database"] as Piece[]],
    ["an API with the engine", ["engine"] as Piece[]],
  ])("is all in the project with %s", async (_, pieces) => {
    const files = await projectFiles("Boutique", { pieces, apps: api });
    expect(missingImports(files)).toEqual([]);
  });
});
