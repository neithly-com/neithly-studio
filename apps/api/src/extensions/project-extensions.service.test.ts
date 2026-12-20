import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LOCK_FILE, readLock } from "@repo/extensions/apply";
import { ExtensionStore } from "@repo/extensions/store";
import { describe, expect, it, onTestFinished } from "vitest";

import { ProjectExtensionsService, sdkFiles } from "#src/extensions/project-extensions.service";
import type { ApplicationsService } from "#src/projects/applications.service";
import { type ExecutorClient, ExecutorError } from "#src/projects/executor-client";
import type { RepositoryService } from "#src/projects/repository.service";

const APP_MODULE = `import { Module } from "@nestjs/common";

import { EnvModule } from "#src/env";

@Module({
imports: [EnvModule],
})
export class AppModule {}
`;

/** A project with one NestJS API in apps/api, and no database. */
const PROJECT: Record<string, string> = {
  "pnpm-workspace.yaml": "packages:\n  - apps/*\n\ncatalog:\n  zod: ^4.6.7\n",
  "apps/api/package.json": `${JSON.stringify({ name: "api", dependencies: {} }, null, 2)}\n`,
  "apps/api/src/app.module.ts": APP_MODULE,
};

function temporary() {
  const dir = mkdtempSync(join(tmpdir(), "project-extensions-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** An instance where a module `hello` is imported, with one plan per value of `loud`. */
function instance() {
  const dir = temporary();
  const folder = join(dir, "hello");
  mkdirSync(join(folder, "plans"), { recursive: true });
  mkdirSync(join(folder, "src"));
  writeFileSync(
    join(folder, "extension.json"),
    JSON.stringify({
      manifest: 2,
      kind: "module",
      id: "alice/hello",
      name: "Hello",
      version: "1.0.0",
      targets: ["nestjs"],
      settings: { loud: { type: "boolean" } },
    }),
  );
  writeFileSync(
    join(folder, ".source.json"),
    JSON.stringify({
      repository: "alice/extensions",
      folder: "hello",
      ref: "v1.0.0",
      commit: "c".repeat(40),
      installedAt: "2026-12-20T00:00:00.000Z",
    }),
  );
  writeFileSync(join(folder, "src/hello.route.ts"), "export default 1;\n");
  writeFileSync(join(folder, "src/shout.route.ts"), "export default 2;\n");
  for (const loud of [false, true]) {
    writeFileSync(
      join(folder, "plans", `loud=${loud}.json`),
      JSON.stringify({
        plan: 1,
        settings: { loud },
        operations: [
          { op: "files", paths: ["src/hello.route.ts", ...(loud ? ["src/shout.route.ts"] : [])] },
          { op: "route", method: "GET", path: "/hello", file: "src/hello.route.ts" },
          ...(loud
            ? [{ op: "route", method: "GET", path: "/shout", file: "src/shout.route.ts" }]
            : []),
        ],
      }),
    );
  }
  return new ExtensionStore(dir);
}

function service(project = PROJECT) {
  const commits: { branch: string; changes: { path: string; content: string | null }[] }[] = [];
  const branches: { name: string; from: string }[] = [];
  const executor = {
    file: async (_: string, __: string, path: string) => {
      if (!(path in project)) throw new ExecutorError(404, "not_found", `No ${path}`);
      return { content: project[path] };
    },
    status: async (_: string, { paths }: { paths: string[] }) => ({
      head: "h",
      files: paths.map((path) => ({ path, sha: path in project ? "s" : null })),
    }),
    describeWorkspace: async () => ({ branches: [{ name: "main" }, { name: "ext/hello" }] }),
  };
  const repositories = {
    createBranch: async (_: string, body: { name: string; from: string }) => {
      branches.push(body);
      return { name: body.name, head: "h1", pushed: false };
    },
    commit: async (
      _: string,
      input: { branch: string; changes: { path: string; content: string | null }[] },
    ) => {
      commits.push(input);
      return { branch: input.branch, commit: "c2", parent: "h1", pushed: false };
    },
  };
  const applications = {
    read: async () => ({
      applications: [
        { id: "a1", slug: "api" },
        { id: "a2", slug: "site" },
      ],
      kinds: { a1: "nestjs", a2: "vite" },
    }),
  };
  return {
    commits,
    branches,
    extensions: new ProjectExtensionsService(
      instance(),
      applications as unknown as ApplicationsService,
      executor as unknown as ExecutorClient,
      repositories as unknown as RepositoryService,
    ),
  };
}

describe("adding a module to a project", () => {
  it("shows what its plan would write, for the settings given, before writing anything", async () => {
    const { extensions, commits } = service();
    const preview = await extensions.preview("p", "hello", {
      branch: "main",
      apps: ["api"],
      settings: { loud: true },
    });
    expect(preview).toMatchObject({
      plan: "loud=true",
      problems: [],
      routes: [
        { method: "GET", path: "/hello" },
        { method: "GET", path: "/shout" },
      ],
    });
    expect(preview.files).toContainEqual({
      path: "packages/hello/src/shout.route.ts",
      change: "added",
    });
    expect(preview.files).toContainEqual({ path: "apps/api/src/app.module.ts", change: "changed" });
    expect(preview.files).toContainEqual({
      path: "packages/extension-sdk/src/nestjs.ts",
      change: "added",
    });
    expect(commits).toEqual([]);
  });

  it("takes the default of a setting not given", async () => {
    const preview = await service().extensions.preview("p", "hello", {
      branch: "main",
      apps: ["api"],
      settings: {},
    });
    expect(preview.plan).toBe("loud=false");
  });

  it("commits it on a branch of its own, named after it and free", async () => {
    const { extensions, commits, branches } = service();
    const added = await extensions.add("p", "hello", {
      branch: "main",
      apps: ["api"],
      settings: {},
    });
    expect(branches).toEqual([{ name: "ext/hello-2", from: "main" }]);
    expect(added).toEqual({ branch: "ext/hello-2", commit: "c2" });
    const lock = commits[0]!.changes.find((change) => change.path === LOCK_FILE)!;
    expect(readLock(lock.content!).extensions.hello).toMatchObject({
      id: "alice/hello",
      apps: ["api"],
    });
  });

  it("refuses an application of another kind, and an extension the instance does not have", async () => {
    const { extensions, commits } = service();
    await expect(
      extensions.add("p", "hello", { branch: "main", apps: ["site"], settings: {} }),
    ).rejects.toMatchObject({
      response: {
        problem: "extension_not_added",
        problems: [expect.stringContaining("apps/site is a vite application")],
      },
    });
    await expect(
      extensions.preview("p", "nowhere", { branch: "main", apps: ["api"], settings: {} }),
    ).rejects.toThrow(/No extension nowhere/);
    expect(commits).toEqual([]);
  });

  it("lists the modules of a branch from its lock file", async () => {
    const { extensions, commits } = service();
    await extensions.add("p", "hello", { branch: "main", apps: ["api"], settings: { loud: true } });
    const lock = commits[0]!.changes.find((change) => change.path === LOCK_FILE)!.content!;
    const listed = await service({ ...PROJECT, [LOCK_FILE]: lock }).extensions.list("p", "main");
    expect(listed.extensions).toEqual([
      expect.objectContaining({
        slug: "hello",
        version: "1.0.0",
        apps: ["api"],
        settings: { loud: true },
      }),
    ]);
  });
});

describe("the runtime a project receives", () => {
  it("is the sources of the SDK without their tests, with a manifest of the project's", () => {
    const files = sdkFiles();
    const paths = files.map((file) => file.path);
    expect(paths).toContain("src/nestjs.ts");
    expect(paths.some((path) => path.endsWith(".test.ts"))).toBe(false);
    const manifest = JSON.parse(files.find((file) => file.path === "package.json")!.content);
    expect(manifest).toMatchObject({
      name: "@repo/extension-sdk",
      dependencies: { zod: "catalog:" },
    });
    expect(manifest.devDependencies).not.toHaveProperty("vitest");
  });
});
