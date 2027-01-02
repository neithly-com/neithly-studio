import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LOCK_FILE, readLock } from "@repo/extensions/apply";
import { ExtensionStore } from "@repo/extensions/store";
import type { TableMatch } from "@repo/schemas";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { BranchChanges } from "#src/extensions/branch-changes";
import { broughtServiceModules } from "#src/extensions/brought-services.fixture";
import type { GitHub } from "#src/extensions/github";
import type { MarketplaceService } from "#src/extensions/marketplace.service";
import {
  badgeModule,
  hashModule,
  hookModule,
  officialModule,
  relatedModule,
  servicesModule,
  sharingModules,
  tableModule,
  teamsModule,
} from "#src/extensions/modules.fixture";
import { ProjectExtensionsService } from "#src/extensions/project-extensions.service";
import { sdkFiles } from "#src/extensions/sdk-files";
import {
  bellModule,
  chimeModule,
  echoFile,
  eventFile,
} from "#src/extensions/workflow-modules.fixture";
import type { ApplicationsService } from "#src/projects/applications.service";
import type { BranchCommits } from "#src/projects/branches/branch-commits.service";
import type { DraftsService } from "#src/projects/branches/drafts.service";
import { type ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";
import type { RepositoryService } from "#src/projects/repository/repository.service";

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
      permissions: { routes: ["GET /hello", "GET /shout"] },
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
  hashModule(join(dir, "hash"));
  hookModule(join(dir, "audit"), "audit", "Audit");
  hookModule(join(dir, "guard"), "guard", "Guard");
  bellModule(join(dir, "bell"));
  teamsModule(join(dir, "teams"));
  badgeModule(join(dir, "badge"));
  servicesModule(join(dir, "invoices"), "invoices", { asks: ["email", "files"] });
  servicesModule(join(dir, "smtp"), "smtp", { answers: "email" });
  broughtServiceModules(dir);
  chimeModule(join(dir, "chime"));
  relatedModule(join(dir, "tower"), "tower", { requires: [{ extension: "alice/chime" }] });
  // Its plan says it starts on an event, its file at a time.
  chimeModule(join(dir, "liar"), "liar", 'every: "minute"');
  relatedModule(join(dir, "needy"), "needy", { requires: [{ extension: "alice/hello" }] });
  relatedModule(join(dir, "pay"), "pay", {}, "2.0.0", { stripe: "^17.0.0" });
  writeFileSync(
    join(dir, "pay/CHANGELOG.md"),
    "## 2.0.0 - 2026-12-20\n\n- PAY_MODE is gone.\n\n## 1.0.0\n\n- First, with PAY_KEY.\n",
  );
  sharingModules(dir);
  tableModule(join(dir, "shelf"));
  officialModule(join(dir, "scope"), "scope");
  officialModule(join(dir, "permissions"), "permissions", ["data/permissions.json"]);
  relatedModule(join(dir, "rival"), "rival", {
    conflicts: [
      {
        extension: "alice/hello",
        reason: { en: "Both answer /hello.", fr: "Les deux répondent à /hello." },
      },
    ],
  });
  return new ExtensionStore(dir);
}

/** GitHub, holding `hello` 0.9.0, whose route said 0, and `pay` 1.0.0, at commit b…b. */
function github(downloads: string[] = [], down = false) {
  return {
    download: async (repository: string, commit: string, into: string) => {
      downloads.push(`${repository}@${commit}`);
      if (down || commit !== "b".repeat(40)) throw new Error("No such commit");
      const root = join(into, "files");
      mkdirSync(join(root, "hello/src"), { recursive: true });
      writeFileSync(join(root, "hello/src/hello.route.ts"), "export default 0;\n");
      // The one before: it sent `muted` too.
      mkdirSync(join(root, "bell/src"), { recursive: true });
      writeFileSync(join(root, "bell/src/rung.event.ts"), eventFile("Rung"));
      writeFileSync(join(root, "bell/src/muted.event.ts"), eventFile("Muted"));
      // The one before: its `echo` gave 0.
      chimeModule(join(root, "chime"));
      writeFileSync(join(root, "chime/src/echo.workflow.ts"), echoFile(0));
      relatedModule(join(root, "pay"), "pay", {}, "1.0.0", { stripe: "^14.0.0" });
      writeFileSync(join(into, "secret.txt"), "not for the project\n");
      return root;
    },
  };
}

/** A project where `hello` 0.9.0 went in, at the commit of its release, its route as given. */
function withOldHello(route: string, files = ["src/hello.route.ts"]) {
  return {
    ...PROJECT,
    "packages/alice--hello/src/hello.route.ts": route,
    [LOCK_FILE]: JSON.stringify({
      version: 1,
      extensions: {
        "alice--hello": {
          id: "alice/hello",
          version: "0.9.0",
          settings: { loud: false },
          plan: "loud=false",
          apps: ["api"],
          source: { repository: "alice/extensions", folder: "hello", commit: "b".repeat(40) },
          files,
          tables: [],
          env: [],
          routes: [{ method: "GET", path: "/hello", file: "src/hello.route.ts" }],
          providers: [],
          nodes: [],
          overrides: {},
        },
      },
    }),
  };
}

function service(
  project: Record<string, string> = PROJECT,
  {
    downloads = [],
    down = false,
    drafted = {},
    meanwhile,
    protectedBranch,
    cutFor,
    registry = [],
    searchDown = false,
    appsUnread = false,
    ...searched
  }: {
    downloads?: string[];
    /** GitHub does not answer. */
    down?: boolean;
    /** The drafts the branch holds, over its files. */
    drafted?: Record<string, string>;
    /** A file another tab saves once the branch was first read. */
    meanwhile?: string;
    /** The branch a protected environment runs: nothing is written there. */
    protectedBranch?: string;
    timedOut?: boolean;
    truncated?: boolean;
    /** The extensions the registry lists, with their versions. */
    registry?: { id: string; versions: string[] }[];
    /** The only name whose search is cut short. */
    cutFor?: string;
    /** The executor cannot search the branch. */
    searchDown?: boolean;
    /** The executor stops answering before the applications are read. */
    appsUnread?: boolean;
  } = {},
) {
  const commits: { branch: string; changes: { path: string; content: string | null }[] }[] = [];
  const branches: { name: string; from: string }[] = [];
  const formatted: string[] = [];
  const searchIn = (
    files: Record<string, string>,
    { query, wholeWord }: { query: string; wholeWord?: boolean },
  ) => ({
    ...searched,
    ...(query === cutFor ? { truncated: true } : {}),
    files: Object.keys(files)
      .filter((path) =>
        wholeWord ? new RegExp(`\\b${query}\\b`).test(files[path]!) : files[path]!.includes(query),
      )
      .map((path) => ({
        path,
        lines: files[path]!.split("\n")
          .map((text, index) => ({ line: index + 1, text }))
          .filter((each) => each.text.includes(query)),
      })),
  });
  const executor = {
    file: async (_: string, __: string, path: string) => {
      if (!(path in project)) throw new ExecutorError(404, "not_found", `No ${path}`);
      return { content: project[path] };
    },
    status: async (_: string, { paths }: { paths: string[] }) => ({
      head: "h",
      files: paths.map((path) => ({ path, sha: path in project ? "s" : null })),
    }),
    search: async (_: string, query: { query: string; wholeWord?: boolean }) => {
      if (searchDown) throw new ExecutorError(503, "executor_unavailable", "The search is down");
      return searchIn(project, query);
    },
    fileList: async () => ({ paths: Object.keys(project) }),
    describeWorkspace: async () => ({ branches: [{ name: "main" }, { name: "ext/alice--hello" }] }),
    // As the fake executor of the projects: one side's change, or both in markers.
    mergeTexts: async (_: string, input: { ours: string; ancestor: string; theirs: string }) =>
      input.ours === input.ancestor
        ? { content: input.theirs, conflicts: 0 }
        : {
            content: `<<<<<<< yours\n${input.ours}=======\n${input.theirs}>>>>>>>\n`,
            conflicts: 1,
          },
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
    formatSettings: async () => ({ options: {}, ignored: [] }),
    // Records what goes through the project's formatter, and gives it back as it is.
    format: async (_: string, body: { path: string; content: string }) => {
      formatted.push(body.path);
      return { content: body.content };
    },
  };
  // The tool commits nothing (ADR 0091): the changes land as drafts of the branch, all or none.
  const saved: { path: string; previous?: string | null }[] = [];
  let reads = 0;
  const drafts = {
    shown: async () => {
      const later = reads++ > 0 ? meanwhile : undefined;
      return {
        head: "h",
        read: async (path: string) => {
          if (path === later) {
            return { content: "// typed\n", base: "h", baseSha: "s", previous: "t2" };
          }
          if (path in drafted) {
            return { content: drafted[path]!, base: "h", baseSha: null, previous: "t1" };
          }
          return path in project
            ? { content: project[path]!, base: "h", baseSha: "s", previous: null }
            : undefined;
        },
      };
    },
    // The files of the branch, the drafts over them.
    search: async (_: string, query: { query: string; wholeWord?: boolean }) =>
      searchIn({ ...project, ...drafted }, query),
    saveMany: async (
      _: string,
      input: {
        branch: string;
        drafts: { path: string; content: string | null; previous?: string | null }[];
        remove?: { path: string; previous: string | null }[];
      },
    ) => {
      saved.push(...input.drafts, ...(input.remove ?? []));
      commits.push({
        branch: input.branch,
        changes: [
          ...input.drafts.map(({ path, content }) => ({ path, content })),
          ...(input.remove ?? []).map(({ path }) => ({ path, content: null })),
        ],
      });
    },
  };
  const marketplace = {
    entries: async () =>
      registry.map(({ id, versions }) => ({
        id,
        key: id.replace("/", "--"),
        kind: "module",
        name: id,
        badges: [],
        versions: versions.map((version) => ({ version, targets: ["nestjs"], engines: {} })),
      })),
  };
  const applications = {
    read: async () => ({
      ...(appsUnread ? { problem: "executor_unavailable", kinds: {} } : {}),
      applications: [
        { id: "a1", slug: "api" },
        { id: "a2", slug: "site" },
        { id: "a3", slug: "worker" },
      ],
      ...(appsUnread ? {} : { kinds: { a1: "nestjs", a2: "vite", a3: "nestjs" } }),
    }),
  };
  return {
    commits,
    saved,
    branches,
    formatted,
    extensions: new ProjectExtensionsService(
      instance(),
      applications as unknown as ApplicationsService,
      executor as unknown as ExecutorClient,
      github(downloads, down) as unknown as GitHub,
      drafts as unknown as DraftsService,
      {
        refuseProtected: async (_: string, branch: string) => {
          if (branch === protectedBranch) {
            throw new ExecutorError(409, "branch_protected", `The branch ${branch} is protected`);
          }
        },
      } as unknown as BranchCommits,
      marketplace as unknown as MarketplaceService,
      new BranchChanges(
        repositories as unknown as RepositoryService,
        drafts as unknown as DraftsService,
      ),
      { TOOL_VERSION: "2026.12.28" },
    ),
  };
}

describe("adding a module to a project", () => {
  it("refuses a protected branch before any plan: no preview, no add, no removal, no routes", async () => {
    const { extensions, commits, saved } = service(PROJECT, {
      protectedBranch: "main",
    });
    const body = { branch: "main", apps: ["api"], settings: {} };
    await expect(extensions.preview("p", "alice--hello", body)).rejects.toMatchObject({
      problem: "branch_protected",
    });
    await expect(extensions.add("p", "alice--hello", body)).rejects.toMatchObject({
      problem: "branch_protected",
    });
    await expect(
      extensions.previewRemoval("p", "alice--hello", {
        branch: "main",
        deleteTables: false,
        withDependants: false,
      }),
    ).rejects.toMatchObject({ problem: "branch_protected" });
    await expect(
      extensions.remove("p", "alice--hello", {
        branch: "main",
        deleteTables: false,
        withDependants: false,
      }),
    ).rejects.toMatchObject({ problem: "branch_protected" });
    await expect(
      extensions.setOverrides("p", "alice--hello", {
        branch: "main",
        overrides: {},
      }),
    ).rejects.toMatchObject({ problem: "branch_protected" });
    expect(commits).toEqual([]);
    expect(saved).toEqual([]);
  });

  it("shows what its plan would write, for the settings given, before writing anything", async () => {
    const { extensions, commits } = service();
    const preview = await extensions.preview("p", "alice--hello", {
      branch: "main",
      apps: ["api"],
      settings: { loud: true },
    });
    expect(preview).toMatchObject({
      plan: "loud=true",
      problems: [],
      renamable: [],
      routes: [
        { method: "GET", path: "/hello" },
        { method: "GET", path: "/shout" },
      ],
    });
    expect(preview.files).toContainEqual({
      path: "packages/alice--hello/src/shout.route.ts",
      change: "added",
    });
    expect(preview.files).toContainEqual({ path: "apps/api/src/app.module.ts", change: "changed" });
    expect(preview.files).toContainEqual({
      path: "packages/extension-sdk/src/nestjs/index.ts",
      change: "added",
    });
    expect(commits).toEqual([]);
  });

  it("still shows the preview, without the taken routes, when the executor cannot search (#1993)", async () => {
    const { extensions } = service(PROJECT, { searchDown: true });
    const preview = await extensions.preview("p", "alice--hello", {
      branch: "main",
      apps: ["api"],
      settings: {},
    });
    expect(preview).toMatchObject({ problems: [], takenRoutes: [] });
    expect(preview.routes.length).toBeGreaterThan(0);
  });

  it("says the prefix the application gives to its routes, to be shown before the base address (#1993)", async () => {
    const body = { branch: "main", apps: ["api"], settings: {} };
    const prefixed = service({
      ...PROJECT,
      "apps/api/src/main.ts": 'app.setGlobalPrefix("api");\n',
    });
    expect(await prefixed.extensions.preview("p", "alice--hello", body)).toMatchObject({
      globalPrefix: "/api",
    });
    expect(await service().extensions.preview("p", "alice--hello", body)).toMatchObject({
      globalPrefix: null,
    });
  });

  it("names the routes of the project that answer where the extension would, under its base address (#1992)", async () => {
    const { extensions } = service({
      ...PROJECT,
      "apps/api/src/hello/hello.controller.ts":
        'import { Controller, Get } from "@nestjs/common";\n@Controller("billing")\nexport class HelloController {\n  @Get("hello")\n  hello() {}\n}\n',
    });
    const preview = await extensions.preview("p", "alice--hello", {
      branch: "main",
      apps: ["api"],
      settings: {},
      baseAddress: "/billing",
    });
    expect(preview.baseAddress).toBe("/billing");
    expect(preview.takenRoutes).toEqual([
      {
        method: "GET",
        path: "/billing/hello",
        project: {
          method: "GET",
          path: "/billing/hello",
          file: "apps/api/src/hello/hello.controller.ts",
        },
      },
    ]);
    // Under another base address nothing is taken.
    expect(
      (
        await extensions.preview("p", "alice--hello", {
          branch: "main",
          apps: ["api"],
          settings: {},
          baseAddress: "/stripe",
        })
      ).takenRoutes,
    ).toEqual([]);
  });

  it("says the hook points it plugs into, with the extensions there by their names", async () => {
    const project = {
      ...PROJECT,
      "pnpm-workspace.yaml":
        'catalog:\n  "@nestjs/common": ^12.3.2\n  "@nestjs/core": ^12.3.2\n  zod: ^4.6.7\n',
    };
    const body = { branch: "main", apps: ["api"], settings: {} };
    const first = service(project);
    const at = "nestjs.imports@1";
    expect(await first.extensions.preview("p", "alice--guard", body)).toMatchObject({
      problems: [],
      hooks: [{ at, before: [], after: [] }],
    });
    await first.extensions.add("p", "alice--guard", body);
    const written = first.commits[0]!.changes.map(({ path, content }) => [path, content!]);
    const { extensions } = service({ ...project, ...Object.fromEntries(written) });
    expect(await extensions.preview("p", "alice--audit", body)).toMatchObject({
      problems: [],
      hooks: [{ at, before: [], after: ["Guard"] }],
    });
  });

  it("leaves out of the preview the runtime the project has already", async () => {
    const runtime = sdkFiles().map((file) => [`packages/extension-sdk/${file.path}`, file.content]);
    const { extensions } = service({ ...PROJECT, ...Object.fromEntries(runtime) });
    const preview = await extensions.preview("p", "alice--hello", {
      branch: "main",
      apps: ["api"],
      settings: {},
    });
    const paths = preview.files.map((file) => file.path);
    expect(paths).toContain("packages/alice--hello/src/hello.route.ts");
    expect(paths.filter((path) => path.startsWith("packages/extension-sdk/"))).toEqual([]);
  });

  it("takes the default of a setting not given", async () => {
    const preview = await service().extensions.preview("p", "alice--hello", {
      branch: "main",
      apps: ["api"],
      settings: {},
    });
    expect(preview.plan).toBe("loud=false");
  });

  it("writes it as drafts of the branch given, and commits nothing", async () => {
    const { extensions, commits, branches } = service();
    const added = await extensions.add("p", "alice--hello", {
      branch: "main",
      apps: ["api"],
      settings: {},
    });
    expect(branches).toEqual([]);
    expect(added).toMatchObject({ branch: "main", extensions: ["alice--hello"] });
    expect(added.files).toContain(LOCK_FILE);
    expect(commits[0]!.branch).toBe("main");
    const lock = commits[0]!.changes.find((change) => change.path === LOCK_FILE)!;
    expect(readLock(lock.content!).extensions["alice--hello"]).toMatchObject({
      id: "alice/hello",
      apps: ["api"],
    });
  });

  it("marks the rules the branch has when Scope is added, and says nothing about them (#1731)", async () => {
    const rules = "packages/neithly-com--permissions/data/permissions.json";
    const { extensions, commits } = service({ ...PROJECT, [rules]: '{ "version": 1 }\n' });
    const asked = { branch: "main", apps: ["api"], settings: {} };
    const shown = await extensions.preview("p", "neithly-com--scope", asked);
    expect(shown.warnings.join("\n")).not.toContain("Permissions is not installed");
    await extensions.add("p", "neithly-com--scope", asked);
    const marked = commits[0]!.changes.find((change) => change.path === rules)?.content;
    expect(JSON.parse(marked ?? "{}")).toMatchObject({ scoped: true });
  });

  it("keeps the roles the branch has when Permissions is first added (#1733)", async () => {
    const roles = 'export const ROLES = ["admin", "courier", "Shop Manager"] as const;\n';
    const { extensions, commits } = service({ ...PROJECT, "packages/db/src/roles.ts": roles });
    await extensions.add("p", "neithly-com--permissions", {
      branch: "main",
      apps: ["api"],
      settings: {},
    });
    const rules = commits[0]!.changes.find((change) =>
      change.path.endsWith("data/permissions.json"),
    );
    const { roles: written } = JSON.parse(rules?.content ?? "{}") as { roles: { name: string }[] };
    expect(written.map((role) => role.name)).toEqual(["admin", "courier", "Shop Manager"]);
  });

  it("formats the TypeScript and JSON it writes with the project's formatter before committing", async () => {
    const { extensions, formatted, commits } = service();
    await extensions.add("p", "alice--hello", { branch: "main", apps: ["api"], settings: {} });
    expect(formatted).toContain("apps/api/src/app.module.ts");
    expect(formatted).toContain("apps/api/src/extensions.ts");
    expect(formatted).toContain(LOCK_FILE);
    expect(formatted.every((path) => /\.(ts|json)$/.test(path))).toBe(true);
    expect(commits[0]!.changes.map((change) => change.path).sort()).toEqual([...formatted].sort());
  });

  it("adds the files as they are when they cannot be formatted, and logs only a failure of the executor", async () => {
    for (const [status, problem, logs] of [
      [400, "invalid", false],
      [503, "executor_unavailable", true],
    ] as const) {
      const { extensions, commits } = service();
      const warn = vi.spyOn(extensions["changes"]["logger"], "warn").mockImplementation(() => {});
      vi.spyOn(extensions["changes"]["repositories"], "format").mockRejectedValue(
        new ExecutorError(status, problem, "No format"),
      );
      await extensions.add("p", "alice--hello", { branch: "main", apps: ["api"], settings: {} });
      expect(commits[0]!.changes.map((change) => change.path)).toContain(LOCK_FILE);
      const line = expect.stringContaining(`${LOCK_FILE} is not formatted: No format`);
      if (logs) expect(warn).toHaveBeenCalledWith(line);
      else expect(warn).not.toHaveBeenCalledWith(line);
    }
  });

  it("refuses an application of another kind, and an extension the instance does not have", async () => {
    const { extensions, commits } = service();
    await expect(
      extensions.add("p", "alice--hello", { branch: "main", apps: ["site"], settings: {} }),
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

  it("answers the executor's 503, not a wrong kind, when the applications cannot be read (#2540)", async () => {
    const { extensions, commits, saved } = service(PROJECT, { appsUnread: true });
    const body = { branch: "main", apps: ["api"], settings: {} };
    const unavailable = { statusCode: 503, problem: "executor_unavailable" };
    await expect(extensions.preview("p", "alice--hello", body)).rejects.toMatchObject(unavailable);
    await expect(extensions.add("p", "alice--hello", body)).rejects.toMatchObject(unavailable);
    expect(commits).toEqual([]);
    expect(saved).toEqual([]);
  });

  it("types the calls of its nodes in the workflows of its applications, in the same branch", async () => {
    const call = (text: string) =>
      `import { runExtensionNode } from "#src/extensions";\n\nexport const hash = () => ${text};\n`;
    const old = call('runExtensionNode("alice--hash", "hash-text", { text: "a" })');
    const { extensions, commits, formatted } = service({
      ...PROJECT,
      "apps/api/src/a.workflow.ts": old,
      // Its names are not known before it runs.
      "apps/api/src/b.workflow.ts": call('runExtensionNode(extension, "hash-text", { text: "a" })'),
      // An application the module is not added to.
      "apps/other/src/c.workflow.ts": old,
    });
    const body = { branch: "main", apps: ["api"], settings: {} };
    const preview = await extensions.preview("p", "alice--hash", body);
    expect(preview.problems).toEqual([]);
    expect(preview.files.filter((file) => file.path.endsWith(".workflow.ts"))).toEqual([
      { path: "apps/api/src/a.workflow.ts", change: "changed" },
    ]);
    await extensions.add("p", "alice--hash", body);
    expect(
      commits[0]!.changes.find((change) => change.path === "apps/api/src/a.workflow.ts")?.content,
    ).toBe(
      'import { Hash } from "#src/extensions";\n\nexport const hash = () => Hash.hashText({ text: "a" });\n',
    );
    expect(formatted).toContain("apps/api/src/a.workflow.ts");
  });

  it("says when the search of the old calls was cut short, and still adds the module", async () => {
    for (const cut of [{ timedOut: true }, { truncated: true }]) {
      const { extensions } = service(PROJECT, cut);
      const preview = await extensions.preview("p", "alice--hash", {
        branch: "main",
        apps: ["api"],
        settings: {},
      });
      expect(preview.problems).toEqual([]);
      expect(preview.warnings).toEqual([expect.stringContaining("runExtensionNode")]);
    }
  });

  it("lists the modules of a project made before the rename, from the old lock", async () => {
    const OLD_lock = "nocode.extensions.json";
    const { [LOCK_FILE]: lock, ...project } = withOldHello("export {};\n");
    const listed = await service({ ...project, [OLD_lock]: lock! }).extensions.list("p", "main");
    expect(listed.extensions.map((extension) => extension.slug)).toEqual(["alice--hello"]);
  });

  it("lists the modules of a branch from its lock file", async () => {
    const { extensions, commits } = service();
    await extensions.add("p", "alice--hello", {
      branch: "main",
      apps: ["api"],
      settings: { loud: true },
    });
    const lock = commits[0]!.changes.find((change) => change.path === LOCK_FILE)!.content!;
    const listed = await service({ ...PROJECT, [LOCK_FILE]: lock }).extensions.list("p", "main");
    expect(listed.extensions).toEqual([
      expect.objectContaining({
        slug: "alice--hello",
        version: "1.0.0",
        apps: ["api"],
        settings: { loud: true },
      }),
    ]);
  });
});

describe("a table of the project with the name of one of the module (#1969)", () => {
  const project = {
    ...PROJECT,
    "pnpm-workspace.yaml": `${PROJECT["pnpm-workspace.yaml"]}  drizzle-orm: 1.0.0-rc.5\n`,
    "packages/db/package.json": "{}",
    "packages/db/src/schema.ts": "export {};\n",
  };
  const path = "packages/db/src/tables/shelf-books.table.ts";
  const own = {
    [path]: `export const shelfBooksTable = snakeCase.table(\n  "shelf_books",\n  {},\n);\n`,
  };
  const body = { branch: "main", apps: ["api"], settings: {} };

  it("is said before anything is written, in the drafts too, until the table is renamed", async () => {
    const problems = [expect.stringContaining(`a table shelf_books already, in ${path}`)];
    const { extensions, commits } = service({ ...project, ...own });
    const refused = await extensions.preview("p", "alice--shelf", body);
    expect(refused.problems).toEqual(problems);
    // The names are given still, or there would be nothing to rename.
    expect(refused.renamable.map((table) => table.name)).toEqual(["shelf_books"]);
    const { extensions: draft } = service(project, { drafted: own });
    expect((await draft.preview("p", "alice--shelf", body)).problems).toEqual(problems);
    expect(commits).toEqual([]);

    const tables = { shelf_books: { name: "shelf_titles" } };
    const renamed = await extensions.preview("p", "alice--shelf", { ...body, tables });
    expect(renamed.problems).toEqual([]);
  });

  it("is not looked for outside the tables of the project", async () => {
    const elsewhere = { "apps/api/src/books.ts": `const label = table("shelf_books");\n` };
    const { extensions } = service({ ...project, ...elsewhere });
    expect((await extensions.preview("p", "alice--shelf", body)).problems).toEqual([]);
  });
});

describe("updating a module of a project", () => {
  it("replaces a file the person left alone with the new version, reading the old one from its release", async () => {
    const downloads: string[] = [];
    const { extensions, commits } = service(withOldHello("export default 0;\n"), { downloads });
    const preview = await extensions.preview("p", "alice--hello", {
      branch: "main",
      apps: ["api"],
      settings: {},
    });
    expect(preview).toMatchObject({ installed: "0.9.0", conflicts: [], warnings: [] });

    await extensions.add("p", "alice--hello", { branch: "main", apps: ["api"], settings: {} });
    const route = commits[0]!.changes.find(
      (change) => change.path === "packages/alice--hello/src/hello.route.ts",
    );
    expect(route?.content).toBe("export default 1;\n");
    // The release is read once for both.
    expect(downloads).toEqual([`alice/extensions@${"b".repeat(40)}`]);
  });

  it("says which routes move under the prefix of the project when the update rewrites its runtime (#1977)", async () => {
    const body = { branch: "main", apps: ["api"], settings: {} };
    const project = {
      ...withOldHello("export default 0;\n"),
      "apps/api/src/main.ts": 'app.setGlobalPrefix("api");\n',
      // The copy of the runtime the project holds is not the one the tool brings.
      "packages/extension-sdk/src/nestjs/extension-routes.ts": "// older\n",
    };
    const preview = await service(project).extensions.preview("p", "alice--hello", body);
    expect(preview.addressChanges).toEqual([
      { extension: "Hello", routes: 1, before: "/", after: "/api" },
    ]);
    // A project that holds no copy of the runtime of its own: nothing of it is rewritten.
    const { "packages/extension-sdk/src/nestjs/extension-routes.ts": __, ...noRuntime } = project;
    expect(
      (await service(noRuntime).extensions.preview("p", "alice--hello", body)).addressChanges,
    ).toEqual([]);
    // With no prefix nothing moves.
    const { "apps/api/src/main.ts": _, ...unprefixed } = project;
    expect(
      (await service(unprefixed).extensions.preview("p", "alice--hello", body)).addressChanges,
    ).toEqual([]);
  });

  it("says the addresses that move before a removal and before a change of routes (#2091)", async () => {
    const base = withOldHello("export default 0;\n");
    const lock = JSON.parse(base[LOCK_FILE]);
    lock.extensions["alice--bye"] = {
      ...lock.extensions["alice--hello"],
      id: "alice/bye",
      baseAddress: "/bye",
      routes: [{ method: "GET", path: "/bye", file: "src/bye.route.ts" }],
    };
    const project = {
      ...base,
      [LOCK_FILE]: JSON.stringify(lock),
      "apps/api/src/main.ts": 'app.setGlobalPrefix("api");\n',
      "packages/extension-sdk/src/nestjs/extension-routes.ts": "// older\n",
    };
    const { extensions } = service(project);
    const removal = await extensions.previewRemoval("p", "alice--hello", {
      branch: "main",
      deleteTables: false,
      withDependants: false,
    });
    // The one that goes has no address left to say.
    expect(removal).toMatchObject({
      globalPrefix: "/api",
      addressChanges: [{ routes: 1, before: "/bye", after: "/api/bye" }],
    });
    const routes = await extensions.previewOverrides("p", "alice--hello", {
      branch: "main",
      overrides: {},
    });
    expect(routes.addressChanges.map((change) => change.after)).toEqual(["/api", "/api/bye"]);
    // The route of the fixture is not written as one: what its author wrote is not read.
    expect(Object.values(routes.written)).toEqual([{ access: null, rateLimit: null }]);
    // No prefix: nothing moves, before either.
    const { "apps/api/src/main.ts": _, ...unprefixed } = project;
    expect(
      (
        await service(unprefixed).extensions.previewRemoval("p", "alice--hello", {
          branch: "main",
          deleteTables: false,
          withDependants: false,
        })
      ).addressChanges,
    ).toEqual([]);
  });

  it("raises a package only the module brought, and refuses once the project uses it (#1958)", async () => {
    const project = {
      ...PROJECT,
      "pnpm-workspace.yaml": `${PROJECT["pnpm-workspace.yaml"]}  stripe: ^14.0.0\n`,
      "apps/api/package.json": JSON.stringify({ dependencies: { stripe: "catalog:" } }),
      "packages/alice--pay/package.json": JSON.stringify({ dependencies: { stripe: "catalog:" } }),
      "packages/alice--pay/src/pay.ts": 'import Stripe from "stripe";\n',
      [LOCK_FILE]: JSON.stringify({
        version: 1,
        extensions: {
          "alice--pay": {
            id: "alice/pay",
            version: "1.0.0",
            settings: {},
            plan: "default",
            apps: ["api"],
            source: { repository: "alice/extensions", folder: "pay", commit: "b".repeat(40) },
            files: ["src/pay.ts"],
            tables: [],
            env: [],
            routes: [],
            providers: [],
            nodes: [],
            overrides: {},
          },
        },
      }),
    };
    const body = { branch: "main", apps: ["api"], settings: {} };
    const { extensions, commits } = service(project);
    await extensions.add("p", "alice--pay", body);
    const workspace = commits[0]!.changes.find((each) => each.path === "pnpm-workspace.yaml");
    expect(workspace?.content).toContain("  stripe: ^17.0.0\n");

    const refusal = [expect.stringContaining("another major version")];
    const uses: Record<string, string>[] = [
      { "apps/api/src/bill.ts": 'import Stripe from "stripe";\n' },
      { "packages/billing/package.json": '{\n  "dependencies": {\n    "stripe": "catalog:"\n' },
    ];
    for (const used of uses) {
      const { extensions: other } = service({ ...project, ...used });
      expect((await other.preview("p", "alice--pay", body)).problems).toEqual(refusal);
    }
    // A file not committed yet counts as well.
    const drafted = { "apps/api/src/bill.ts": 'import Stripe from "stripe";\n' };
    const { extensions: draft } = service(project, { drafted });
    expect((await draft.preview("p", "alice--pay", body)).problems).toEqual(refusal);
    // A search cut short cannot tell: the version of the project is not touched.
    const { extensions: cut } = service(project, { truncated: true });
    expect((await cut.preview("p", "alice--pay", body)).problems).toEqual(refusal);
  });

  it("says the names the new version no longer has, with the notes of the versions between (#1970)", async () => {
    const project = {
      ...PROJECT,
      "packages/alice--pay/src/pay.ts": "export default 1;\n",
      [LOCK_FILE]: JSON.stringify({
        version: 1,
        extensions: {
          "alice--pay": {
            id: "alice/pay",
            version: "1.0.0",
            settings: {},
            plan: "default",
            apps: ["api"],
            source: { repository: "alice/extensions", folder: "pay", commit: "b".repeat(40) },
            files: ["src/pay.ts"],
            tables: [],
            env: ["PAY_MODE", "PAY_KEY"].map((name) => ({ name, secret: false })),
            routes: [],
            providers: [],
            nodes: [],
            overrides: {},
          },
        },
      }),
    };
    const registry = [{ id: "alice/pay", versions: ["2.1.0", "2.0.0", "1.5.0", "1.0.0"] }];
    const body = { branch: "main", apps: ["api"], settings: {} };
    const { updates } = await service(project, { registry }).extensions.preview(
      "p",
      "alice--pay",
      body,
    );
    const variable = { kind: "variable", table: null };
    expect(updates).toEqual([
      {
        key: "alice--pay",
        name: "pay",
        from: "1.0.0",
        to: "2.0.0",
        repository: "alice/extensions",
        gone: [
          { ...variable, name: "PAY_MODE" },
          { ...variable, name: "PAY_KEY" },
        ],
        // That of the version installed is behind: what it says of PAY_KEY is no answer.
        notes: [
          {
            version: "2.0.0",
            date: "2026-12-20",
            text: "- PAY_MODE is gone.",
            names: ["PAY_MODE"],
          },
        ],
        silent: ["1.5.0"],
      },
    ]);
    // A first add loses nothing.
    const { extensions } = service(PROJECT, { registry });
    expect((await extensions.preview("p", "alice--pay", body)).updates).toEqual([]);
  });

  it("says the names other settings of the same version take out, with no note (#2021)", async () => {
    const project = {
      ...PROJECT,
      "packages/alice--hello/src/hello.route.ts": "export default 1;\n",
      [LOCK_FILE]: JSON.stringify({
        version: 1,
        extensions: {
          "alice--hello": {
            id: "alice/hello",
            version: "1.0.0",
            settings: { loud: true },
            plan: "loud=true",
            apps: ["api"],
            source: { repository: "alice/extensions", folder: "hello", commit: "c".repeat(40) },
            files: ["src/hello.route.ts"],
            tables: [],
            env: [{ name: "HELLO_VOLUME", secret: false }],
            routes: [],
            providers: [],
            nodes: [],
            overrides: {},
          },
        },
      }),
    };
    const { extensions } = service(project);
    const preview = async (loud: boolean) =>
      (
        await extensions.preview("p", "alice--hello", {
          branch: "main",
          apps: ["api"],
          settings: { loud },
        })
      ).updates;
    expect(await preview(false)).toEqual([
      {
        key: "alice--hello",
        name: "Hello",
        from: "1.0.0",
        to: "1.0.0",
        repository: "alice/extensions",
        gone: [{ kind: "variable", table: null, name: "HELLO_VOLUME" }],
        notes: [],
        silent: [],
      },
    ]);
    expect(await preview(true)).toEqual([]);
  });

  it("refuses the update when the version installed cannot be read, and writes nothing (#1710)", async () => {
    const { extensions, commits } = service(withOldHello("export default 0; // mine\n"), {
      down: true,
    });
    const body = { branch: "main", apps: ["api"], settings: {} };
    const preview = await extensions.preview("p", "alice--hello", body);
    expect(preview.problems).toEqual([expect.stringContaining("GitHub did not give Hello 0.9.0")]);
    expect(preview.warnings).toEqual([]);
    await expect(extensions.add("p", "alice--hello", body)).rejects.toMatchObject({
      response: { problem: "extension_not_added" },
    });
    expect(commits).toEqual([]);
  });

  it("merges a file both the person and the new version changed, and names the conflicts", async () => {
    const { extensions, commits, formatted } = service(withOldHello("export default 0; // mine\n"));
    const preview = await extensions.preview("p", "alice--hello", {
      branch: "main",
      apps: ["api"],
      settings: {},
    });
    expect(preview.conflicts).toEqual(["packages/alice--hello/src/hello.route.ts"]);
    // The old and the new version go through the project's formatter before they are merged.
    expect(
      formatted.filter((path) => path.endsWith("hello.route.ts")).length,
    ).toBeGreaterThanOrEqual(2);

    await extensions.add("p", "alice--hello", { branch: "main", apps: ["api"], settings: {} });
    const route = commits[0]!.changes.find(
      (change) => change.path === "packages/alice--hello/src/hello.route.ts",
    );
    expect(route?.content).toBe(
      "<<<<<<< yours\nexport default 0; // mine\n=======\nexport default 1;\n>>>>>>>\n",
    );
  });

  it("reads nothing out of the folder of the release, whatever the lock file says", async () => {
    const project = withOldHello("export default 0; // mine\n", [
      "src/hello.route.ts",
      "../secret.txt",
      "/etc/passwd",
    ]);
    const { extensions, commits } = service(project);
    await extensions.add("p", "alice--hello", { branch: "main", apps: ["api"], settings: {} });
    const written = commits[0]!.changes.map((change) => change.content ?? "").join("");
    expect(written).not.toContain("not for the project");
  });
});

describe("removing a module from a project", () => {
  /** The project once `hello` is added, as the commit of the add leaves it. */
  async function withHello() {
    const { extensions, commits } = service();
    await extensions.add("p", "alice--hello", { branch: "main", apps: ["api"], settings: {} });
    const project = { ...PROJECT };
    for (const change of commits[0]!.changes) {
      if (change.content === null) delete project[change.path];
      else project[change.path] = change.content;
    }
    return project;
  }

  it("says a module already on the branch is there, instead of a branch with nothing in it (E4)", async () => {
    const body = { branch: "main", apps: ["api"], settings: {} };
    const { extensions, commits, branches } = service(await withHello());
    expect((await extensions.preview("p", "alice--hello", body)).files).toEqual([]);
    await expect(extensions.add("p", "alice--hello", body)).rejects.toMatchObject({
      response: {
        problem: "extension_not_added",
        message: "Hello 1.0.0 is already on main: nothing to change",
      },
    });
    expect(commits).toEqual([]);
    expect(branches).toEqual([]);
  });

  it("tells the branches that have a module, for an instance that would uninstall it (E6)", async () => {
    expect(await service().extensions.branchesWith("p", "alice--hello")).toEqual([]);
    expect(await service(await withHello()).extensions.branchesWith("p", "alice--hello")).toEqual([
      "main",
      "ext/alice--hello",
    ]);
  });

  it("gives what an extension says of its removal, from the lock (ADR 0091)", async () => {
    const project = await withHello();
    const lock = readLock(project[LOCK_FILE]);
    lock.extensions["alice--hello"]!.removal = {
      title: { en: "Hello closes", fr: "Hello ferme" },
      text: { en: "Nothing says hello.", fr: "Plus rien ne dit bonjour." },
    };
    project[LOCK_FILE] = `${JSON.stringify(lock, null, 2)}\n`;
    const body = { branch: "main", deleteTables: false, withDependants: false };

    const said = await service(project).extensions.previewRemoval("p", "alice--hello", body);
    expect(said.notices).toEqual([
      {
        key: "alice--hello",
        name: expect.any(String),
        title: { en: "Hello closes", fr: "Hello ferme" },
        text: { en: "Nothing says hello.", fr: "Plus rien ne dit bonjour." },
      },
    ]);
    // The table of what closes is read from its document on the branch.
    const listed = readLock(project[LOCK_FILE]);
    listed.extensions["alice--hello"]!.removal!.list = {
      document: "rules.json",
      path: "rules.*",
      when: [{ path: "$", equals: "granted" }],
      columns: [{ title: { en: "Table" }, capture: 1 }],
    };
    const withDocument = {
      ...project,
      [LOCK_FILE]: `${JSON.stringify(listed, null, 2)}\n`,
      "packages/alice--hello/data/rules.json": JSON.stringify({
        rules: { clients: "granted", orders: "denied" },
      }),
    };
    const table = await service(withDocument).extensions.previewRemoval("p", "alice--hello", body);
    expect(table.notices[0]!.list).toEqual({ columns: [{ en: "Table" }], rows: [["clients"]] });
    const silent = await service(await withHello()).extensions.previewRemoval(
      "p",
      "alice--hello",
      body,
    );
    expect(silent.notices).toEqual([]);
  });

  it("shows what goes, then commits it on a branch of its own", async () => {
    const { extensions, commits, branches } = service(await withHello());
    const preview = await extensions.previewRemoval("p", "alice--hello", {
      branch: "main",
      deleteTables: false,
      withDependants: false,
    });
    expect(preview.problems).toEqual([]);
    expect(preview.files).toContainEqual({
      path: "packages/alice--hello/src/hello.route.ts",
      change: "removed",
    });
    expect(commits).toEqual([]);

    const removed = await extensions.remove("p", "alice--hello", {
      branch: "main",
      deleteTables: false,
      withDependants: false,
    });
    expect(branches).toEqual([]);
    expect(removed).toMatchObject({ branch: "main", extensions: ["alice--hello"] });
    const lock = commits[0]!.changes.find((change) => change.path === LOCK_FILE)!;
    expect(readLock(lock.content!).extensions).toEqual({});
  });

  it("warns, before a removal, of the steps that still call its nodes (#1226)", async () => {
    const workflow = `import { Step } from "@repo/workflow";

import { Hash, runExtensionNode } from "#src/extensions";

export class AWorkflow {
  @Step()
  async hash() {
    return Hash.hashText({ text: "a" });
  }

  @Step()
  async dynamic(name: string) {
    return runExtensionNode("alice--hash", name, {});
  }
}
`;
    const { extensions, commits } = service();
    await extensions.add("p", "alice--hash", { branch: "main", apps: ["api"], settings: {} });
    const project: Record<string, string> = { ...PROJECT };
    for (const change of commits[0]!.changes) {
      if (change.content === null) delete project[change.path];
      else project[change.path] = change.content;
    }
    const body = { branch: "main", deleteTables: false, withDependants: false };
    const before = await service(project).extensions.previewRemoval("p", "alice--hash", body);
    expect(before.warnings).toEqual([]);

    project["apps/api/src/a.workflow.ts"] = workflow;
    const preview = await service(project).extensions.previewRemoval("p", "alice--hash", body);
    expect(preview.warnings).toEqual([
      "apps/api/src/a.workflow.ts, step hash, still calls Hash.hashText: it fails without the extension",
      "apps/api/src/a.workflow.ts, step dynamic, still calls runExtensionNode: it fails without the extension",
    ]);
  });

  it("takes out the packages the module brought, unless the code of the app imports them (#1562)", async () => {
    const { extensions, commits } = service();
    await extensions.add("p", "alice--hello", { branch: "main", apps: ["api"], settings: {} });
    const project: Record<string, string> = { ...PROJECT };
    for (const change of commits[0]!.changes) {
      if (change.content === null) delete project[change.path];
      else project[change.path] = change.content;
    }
    const manifest = () => JSON.parse(project["apps/api/package.json"]!).dependencies;
    expect(manifest()).toHaveProperty("zod");
    const body = { branch: "main", deleteTables: false, withDependants: false };

    const free = await service(project).extensions.previewRemoval("p", "alice--hello", body);
    expect(free.warnings).toEqual([]);
    expect(free.files).toContainEqual({ path: "apps/api/package.json", change: "changed" });

    project["apps/api/src/a.ts"] = 'import { z } from "zod";\nexport const a = z.string();\n';
    const used = await service(project).extensions.previewRemoval("p", "alice--hello", body);
    expect(used.warnings.join()).toMatch(/apps\/api still imports zod/);
  });

  it("keeps a package only a draft imports, or whose own search was cut short", async () => {
    const { extensions, commits } = service();
    await extensions.add("p", "alice--pay", { branch: "main", apps: ["api"], settings: {} });
    const project: Record<string, string> = { ...PROJECT };
    for (const { path, content } of commits[0]!.changes) {
      if (content !== null) project[path] = content;
    }
    const body = { branch: "main", deleteTables: false, withDependants: false };
    const kept = async (given: Parameters<typeof service>[1]) => {
      const { extensions: next } = service(project, given);
      const { warnings } = await next.previewRemoval("p", "alice--pay", body);
      return ["stripe", "zod"].filter((name) => warnings.join().includes(`imports ${name}`));
    };
    expect(await kept({})).toEqual([]);
    const file = "apps/api/src/bill.ts";
    expect(await kept({ drafted: { [file]: 'import Stripe from "stripe";\n' } })).toEqual([
      "stripe",
    ]);
    expect(await kept({ cutFor: "stripe" })).toEqual(["stripe"]);
  });

  it("deletes the tables only with the name typed again, and refuses a module the branch lacks", async () => {
    const { extensions, commits } = service(await withHello());
    await expect(
      extensions.remove("p", "alice--hello", {
        branch: "main",
        deleteTables: true,
        withDependants: false,
        confirm: "Alice--hello",
      }),
    ).rejects.toMatchObject({ response: { problem: "extension_not_removed" } });
    await expect(
      service().extensions.remove("p", "alice--hello", {
        branch: "main",
        deleteTables: false,
        withDependants: false,
      }),
    ).rejects.toMatchObject({
      response: { problems: ["The branch has no extension alice--hello"] },
    });
    expect(commits).toEqual([]);
    await extensions.remove("p", "alice--hello", {
      branch: "main",
      deleteTables: true,
      withDependants: false,
      confirm: "alice--hello",
    });
    expect(commits[0]!.changes.some((change) => change.path === LOCK_FILE)).toBe(true);
  });
});

describe("overriding the routes of a module", () => {
  it("lists the modules as the drafts of the branch leave them, as the preview does (#2194)", async () => {
    const { extensions, commits } = service();
    await extensions.add("p", "alice--hello", { branch: "main", apps: ["api"], settings: {} });
    const lock = commits[0]!.changes.find((change) => change.path === LOCK_FILE)!.content!;
    // Removed as drafts, nothing committed: it is no longer there to update.
    const removed = JSON.stringify({ ...JSON.parse(lock), extensions: {} });
    const left = service({ ...PROJECT, [LOCK_FILE]: lock }, { drafted: { [LOCK_FILE]: removed } });
    expect((await left.extensions.list("p", "main")).extensions).toEqual([]);
    // Added as drafts: there already.
    const drafted = service(PROJECT, { drafted: { [LOCK_FILE]: lock } });
    expect((await drafted.extensions.list("p", "main")).extensions).toMatchObject([
      { slug: "alice--hello" },
    ]);
    // Its window of routes lists those of the drafts: each is read there.
    const body = { branch: "main", overrides: {} };
    const { written } = await drafted.extensions.previewOverrides("p", "alice--hello", body);
    expect(Object.keys(written)).toEqual(["GET /hello"]);
  });

  it("writes the overrides as drafts of the branch, and lists them", async () => {
    const { extensions, commits } = service();
    await extensions.add("p", "alice--hello", { branch: "main", apps: ["api"], settings: {} });
    const project = { ...PROJECT };
    for (const change of commits[0]!.changes)
      if (change.content) project[change.path] = change.content;

    const routes = service(project);
    const done = await routes.extensions.setOverrides("p", "alice--hello", {
      branch: "main",
      overrides: { "GET /hello": { path: "/hi", access: "user" } },
    });
    expect(done).toMatchObject({ branch: "main", extensions: ["alice--hello"] });
    expect(routes.commits[0]!.changes.map((change) => change.path).sort()).toEqual([
      "apps/api/src/extensions.ts",
      LOCK_FILE,
    ]);
    const lock = routes.commits[0]!.changes.find((change) => change.path === LOCK_FILE)!.content!;
    const listed = await service({ ...project, [LOCK_FILE]: lock }).extensions.list("p", "main");
    expect(listed.extensions[0]?.overrides).toEqual({
      "GET /hello": { path: "/hi", access: "user" },
    });
    await expect(
      routes.extensions.setOverrides("p", "alice--hello", {
        branch: "main",
        overrides: { "GET /nowhere": { path: "/x" } },
      }),
    ).rejects.toMatchObject({
      response: {
        problem: "routes_not_changed",
        said: [{ message: { code: "noRoute", key: "alice--hello", route: "GET /nowhere" } }],
      },
    });
  });

  it("closes the routes that may replace those an update takes out with settings, until chosen", async () => {
    const old = withOldHello("export default 0;\n");
    const project = {
      ...old,
      [LOCK_FILE]: old[LOCK_FILE]!.replace(
        /"routes":\[.*?\](.*)"overrides":\{\}/,
        `"routes":[{"method":"GET","path":"/hello/:id","file":"src/hello.route.ts"}]$1"overrides":{"GET /hello/:id":{"access":{"role":"staff"}}}`,
      ),
    };
    const body = { branch: "main", apps: ["api"], settings: {} };
    const { extensions } = service(project);
    const preview = await extensions.preview("p", "alice--hello", body);
    expect(preview.problems).toEqual([]);
    const own = { extension: "alice--hello", name: "Hello", route: "GET /hello" };
    expect(preview.routeSettings).toEqual([
      { ...own, state: "closed", from: "GET /hello/:id", own: null, access: { role: "staff" } },
    ]);

    const written = async (open?: "before" | "extension") => {
      const { extensions: fresh, commits } = service(project);
      const openRoutes = open && { "alice--hello": { "GET /hello": open } };
      await fresh.add("p", "alice--hello", { ...body, ...(openRoutes ? { openRoutes } : {}) });
      const lock = commits[0]!.changes.find(({ path }) => path === LOCK_FILE)!.content!;
      return readLock(lock).extensions["alice--hello"]!.overrides["GET /hello"];
    };
    expect(await written()).toEqual({ access: "closed" });
    expect(await written("before")).toEqual({ access: { role: "staff" } });
    expect(await written("extension")).toBeUndefined();
  });

  it("says what stays set on a route, and shows none of a route that went", async () => {
    const old = withOldHello("export default 0;\n");
    const project = {
      ...old,
      [LOCK_FILE]: old[LOCK_FILE]!.replace(
        '"overrides":{}',
        '"overrides":{"GET /hello":{"access":"key"},"GET /gone":{"access":"user"}}',
      ),
    };
    const { extensions } = service(project);
    const body = { branch: "main", apps: ["api"], settings: {} };
    const preview = await extensions.preview("p", "alice--hello", body);
    expect(preview.routeSettings).toMatchObject([
      { route: "GET /hello", state: "kept", from: null, access: "key" },
    ]);
    const { extensions: listed } = await extensions.list("p", "main");
    expect(listed[0]?.overrides).toEqual({ "GET /hello": { access: "key" } });
  });
});

describe("another tab writing while a module is added or changed (#1709)", () => {
  const body = { branch: "main", apps: ["api"], settings: {} };

  // Saved over what was read to work the files out: the drafts service refuses the other's.
  it("says it wrote over the branch as it first read it, not as it is at the end", async () => {
    const { extensions, saved } = service(PROJECT, { meanwhile: "apps/api/src/app.module.ts" });
    await extensions.add("p", "alice--hello", body);
    expect(saved.find((draft) => draft.path === "apps/api/src/app.module.ts")).toMatchObject({
      previous: null,
    });
  });

  it("removes a module from the branch as it first read it", async () => {
    const added = service();
    await added.extensions.add("p", "alice--hello", body);
    const project = { ...PROJECT };
    for (const change of added.commits[0]!.changes)
      if (change.content) project[change.path] = change.content;

    const { extensions, saved } = service(project, { meanwhile: "apps/api/src/extensions.ts" });
    await extensions.remove("p", "alice--hello", {
      branch: "main",
      deleteTables: false,
      withDependants: false,
    });
    expect(saved.find((draft) => draft.path === "apps/api/src/extensions.ts")).toMatchObject({
      previous: null,
    });
  });

  it("counts a module only a draft holds, before adding or removing another", async () => {
    const added = service();
    await added.extensions.add("p", "alice--needy", body);
    const drafted = Object.fromEntries(
      added.commits[0]!.changes.flatMap(({ path, content }) =>
        content === null ? [] : [[path, content]],
      ),
    );

    const { extensions } = service(PROJECT, { drafted });
    await expect(extensions.add("p", "alice--rival", body)).rejects.toMatchObject({
      response: { problem: "extension_not_added" },
    });
    const preview = await extensions.previewRemoval("p", "alice--hello", {
      branch: "main",
      deleteTables: false,
      withDependants: false,
    });
    expect(preview.neededBy).toEqual([{ key: "alice--needy", name: "needy" }]);
  });

  it("changes the routes of a module only a draft holds", async () => {
    const added = service();
    await added.extensions.add("p", "alice--hello", body);
    const drafted = Object.fromEntries(
      added.commits[0]!.changes.flatMap(({ path, content }) =>
        content === null ? [] : [[path, content]],
      ),
    );

    const { extensions, saved } = service(PROJECT, { drafted });
    await extensions.setOverrides("p", "alice--hello", {
      branch: "main",
      overrides: { "GET /hello": { path: "/hi" } },
    });
    expect(saved.find((draft) => draft.path === LOCK_FILE)).toMatchObject({ previous: "t1" });
  });
});

describe("the runtime a project receives", () => {
  it("is the sources of the SDK without their tests, with a manifest of the project's", () => {
    const files = sdkFiles();
    const paths = files.map((file) => file.path);
    expect(paths).toContain("src/nestjs/index.ts");
    expect(paths.some((path) => path.endsWith(".test.ts"))).toBe(false);
    const manifest = JSON.parse(files.find((file) => file.path === "package.json")!.content);
    expect(manifest).toMatchObject({
      name: "@repo/extension-sdk",
      dependencies: { zod: "catalog:" },
    });
    expect(manifest.devDependencies).not.toHaveProperty("vitest");
  });
});

describe("extensions that need or exclude each other (ADR 0091)", () => {
  const body = { branch: "main", apps: ["api"], settings: {} };

  it("shows what a module brings with it, and writes them all as one set of drafts", async () => {
    const { extensions, commits } = service();
    const preview = await extensions.preview("p", "alice--needy", body);
    expect(preview.problems).toEqual([]);
    expect(preview.set.map(({ key, action, reason }) => [key, action, reason])).toEqual([
      ["alice--hello", "add", "dependency"],
      ["alice--needy", "add", "chosen"],
    ]);
    expect(commits).toEqual([]);

    const added = await extensions.add("p", "alice--needy", body);
    expect(added.extensions).toEqual(["alice--hello", "alice--needy"]);
    const lock = readLock(
      commits[0]!.changes.find((change) => change.path === LOCK_FILE)!.content!,
    );
    expect(Object.keys(lock.extensions).toSorted()).toEqual(["alice--hello", "alice--needy"]);
    expect(lock.extensions["alice--hello"]).toMatchObject({ reason: "dependency" });
    expect(commits[0]!.changes.map((change) => change.path)).toContain(
      "packages/alice--needy/src/needy.ts",
    );
    expect(commits[0]!.changes.map((change) => change.path)).toContain(
      "packages/alice--hello/src/hello.route.ts",
    );
  });

  it("refuses a module that a declared incompatibility excludes, before writing anything", async () => {
    const first = service();
    await first.extensions.add("p", "alice--hello", body);
    const written = Object.fromEntries(
      first.commits[0]!.changes.map(({ path, content }) => [path, content!]),
    );
    const { extensions, commits } = service({ ...PROJECT, ...written });
    const preview = await extensions.preview("p", "alice--rival", body);
    expect(preview.problems.length).toBeGreaterThan(0);
    await expect(extensions.add("p", "alice--rival", body)).rejects.toMatchObject({
      response: { problem: "extension_not_added" },
    });
    expect(commits).toEqual([]);
  });

  it("links a module to one it does without, as that one comes and goes (ADR 0109)", async () => {
    const links = "packages/alice--greeter/extension-links.ts";
    const project: Record<string, string> = { ...PROJECT };
    const apply = async (act: (extensions: ProjectExtensionsService) => Promise<unknown>) => {
      const { extensions, commits } = service({ ...project });
      await act(extensions);
      for (const { path, content } of commits[0]!.changes) {
        if (content === null) delete project[path];
        else project[path] = content!;
      }
      return commits[0]!.changes.map(({ path }) => path);
    };
    await apply((extensions) => extensions.add("p", "alice--greeter", body));
    expect(project[links]).toContain("undefined as");

    // The files of the module that is there already are read to link it.
    expect(await apply((extensions) => extensions.add("p", "alice--sharer", body))).toContain(
      links,
    );
    expect(project[links]).toContain("@repo/alice--sharer/public");
    await apply((extensions) =>
      extensions.remove("p", "alice--sharer", {
        branch: "main",
        deleteTables: false,
        withDependants: false,
      }),
    );
    expect(project[links]).toContain("undefined as");
  });

  it("refuses to remove a module another needs, and removes both when asked", async () => {
    const first = service();
    await first.extensions.add("p", "alice--needy", body);
    const written = Object.fromEntries(
      first.commits[0]!.changes.map(({ path, content }) => [path, content!]),
    );
    const { extensions, commits } = service({ ...PROJECT, ...written });
    const alone = { branch: "main", deleteTables: false, withDependants: false };
    const preview = await extensions.previewRemoval("p", "alice--hello", alone);
    expect(preview.neededBy).toEqual([{ key: "alice--needy", name: "needy" }]);
    expect(preview.problems.length).toBeGreaterThan(0);
    // Each sentence the console translates comes with its code, in the preview and in the refusal.
    const said = [
      {
        text: preview.problems[0],
        message: { code: "neededBy", needers: ["alice--needy"], needed: "alice--hello" },
      },
    ];
    expect(preview.said).toEqual(said);
    await expect(extensions.remove("p", "alice--hello", alone)).rejects.toMatchObject({
      response: { problem: "extension_not_removed", said },
    });
    expect(commits).toEqual([]);

    // Asked to drop its tables, those of the other extension stay.
    const tabled = JSON.parse(written[LOCK_FILE]!);
    for (const [key, name] of [
      ["alice--hello", "greetings"],
      ["alice--needy", "needs"],
    ]) {
      const file = `src/${name}.table.ts`;
      tabled.extensions[key!].tables = [{ name, file }];
      tabled.extensions[key!].files.push(file);
      written[`packages/${key}/${file}`] = "export const rows = 1;\n";
    }
    const both = await service({
      ...PROJECT,
      ...written,
      [LOCK_FILE]: JSON.stringify(tabled),
    }).extensions.previewRemoval("p", "alice--hello", {
      branch: "main",
      deleteTables: true,
      withDependants: true,
    });
    expect(both.problems).toEqual([]);
    expect(both.tables.toSorted((a, b) => a.name.localeCompare(b.name))).toEqual([
      { name: "greetings", kept: false, own: true },
      { name: "needs", kept: true, own: false },
    ]);

    const removed = await extensions.remove("p", "alice--hello", {
      ...alone,
      withDependants: true,
    });
    expect(removed.extensions.toSorted()).toEqual(["alice--hello", "alice--needy"]);
    const lock = readLock(
      commits[0]!.changes.find((change) => change.path === LOCK_FILE)!.content!,
    );
    expect(lock.extensions).toEqual({});
  });
});

describe("an extension that sends events (ADR 0097)", () => {
  const WITH_ENGINE: Record<string, string> = {
    ...PROJECT,
    "apps/api/src/workflows/workflows.module.ts":
      "export class WorkflowsModule {\n  static forFeature({ events }) {}\n}\n",
  };
  const USER = "apps/api/src/ring/on-muted.workflow.ts";
  const USES = "@Workflow({ trigger: { event: bellMutedEvent.name } })\n";
  const add = { branch: "main", apps: ["api"], settings: {} };
  const remove = { branch: "main", deleteTables: false, withDependants: false };

  async function withBell() {
    const { extensions, commits } = service(WITH_ENGINE);
    await extensions.add("p", "alice--bell", add);
    const project = { ...WITH_ENGINE };
    for (const { path, content } of commits[0]!.changes) {
      if (content !== null) project[path] = content;
    }
    return project;
  }

  /** The project where the version before went in, which sent `muted` too. */
  async function withOldBell() {
    const project = await withBell();
    const lock = JSON.parse(project[LOCK_FILE]!);
    const bell = lock.extensions["alice--bell"];
    bell.version = "0.9.0";
    bell.source.commit = "b".repeat(40);
    bell.files.push("src/muted.event.ts");
    bell.events.push({ file: "src/muted.event.ts", label: "Muted" });
    project[LOCK_FILE] = JSON.stringify(lock);
    // As the tool writes it, for the packages of the project.
    project["packages/alice--bell/src/muted.event.ts"] = project[
      "packages/alice--bell/src/rung.event.ts"
    ]!.replace("Rung", "Muted");
    return project;
  }

  it("goes in an application that has the engine, and says it needs it in one that has not", async () => {
    const without = await service().extensions.preview("p", "alice--bell", add);
    expect(without.problems).toEqual([expect.stringContaining("engine")]);
    const project = await withBell();
    expect(project["apps/api/src/extensions.ts"]).toContain(
      'export const bellRungEvent = engineEvent("alice--bell.rung"',
    );
  });

  it("says in the preview the events it sends and what starts each of its workflows", async () => {
    const { extensions } = service({
      ...WITH_ENGINE,
      "packages/workflow/src/registry.ts": "schedule?: string;\n",
    });
    const preview = await extensions.preview("p", "alice--chime", add);
    expect(preview.problems).toEqual([]);
    expect(preview.events).toEqual([
      { file: "src/struck.event.ts", label: "Struck", extension: null },
    ]);
    expect(preview.workflows).toEqual([
      {
        file: "src/echo.workflow.ts",
        label: "Echo",
        extension: null,
        event: "Struck",
        schedule: null,
        added: true,
        // `() => 1` is not a block of calls to the engine: named, not drawn.
        drawn: null,
      },
      {
        file: "src/wind.workflow.ts",
        label: "Wind up",
        extension: null,
        added: true,
        drawn: null,
        event: null,
        schedule: { cron: "0 8 * * *", timezone: "UTC" },
      },
    ]);
  });

  it("says in the preview the workflows of an extension it brings along (#1856)", async () => {
    const { extensions } = service({
      ...WITH_ENGINE,
      "packages/workflow/src/registry.ts": "schedule?: string;\n",
    });
    const preview = await extensions.preview("p", "alice--tower", add);
    expect(preview.problems).toEqual([]);
    expect(preview.workflows.map(({ label, extension }) => [label, extension])).toEqual([
      ["Echo", "chime"],
      ["Wind up", "chime"],
    ]);
  });

  it("refuses a plan that says another start than the file of the workflow", async () => {
    const { extensions, commits } = service(WITH_ENGINE);
    await expect(extensions.add("p", "alice--liar", add)).rejects.toMatchObject({
      response: {
        problems: [
          "src/echo.workflow.ts does not say what the plan says of it: build the plans again",
        ],
      },
    });
    expect(commits).toEqual([]);
  });

  it("keeps, at an update, the code that is committed, not the draft over it", async () => {
    const engine = { ...WITH_ENGINE, "packages/workflow/src/registry.ts": "schedule?: string;\n" };
    const first = service(engine);
    await first.extensions.add("p", "alice--chime", add);
    const project: Record<string, string> = { ...engine };
    for (const { path, content } of first.commits[0]!.changes) project[path] = content!;
    const lock = JSON.parse(project[LOCK_FILE]!);
    lock.extensions["alice--chime"].version = "0.9.0";
    lock.extensions["alice--chime"].source.commit = "b".repeat(40);
    project[LOCK_FILE] = JSON.stringify(lock);
    const file = "packages/alice--chime/src/echo.workflow.ts";
    const giving = (number: number) => project[file]!.replace(/\(\) => \d/, `() => ${number}`);
    project[file] = giving(0);

    const { extensions, commits } = service(project, { drafted: { [file]: giving(5) } });
    await extensions.add("p", "alice--chime", add);
    const kept = commits[0]!.changes.filter(({ path }) => path.includes("/kept/echo.v1/"));
    expect(kept.map(({ path }) => path)).toContain(
      "packages/alice--chime/kept/echo.v1/src/echo.workflow.ts",
    );
    const code = kept.find(({ path }) => path.endsWith("/echo.workflow.ts"))!.content;
    expect(code).toContain("() => 0");
  });

  it("keeps an event a new version no longer sends while a file uses it, a draft included", async () => {
    const old = await withOldBell();
    const kept = "packages/alice--bell/kept/muted.event.ts";
    const used = service(old, { drafted: { [USER]: USES } });
    expect((await used.extensions.preview("p", "alice--bell", add)).warnings).toEqual([
      expect.stringContaining(USER),
    ]);
    await used.extensions.add("p", "alice--bell", add);
    expect(used.commits[0]!.changes.map((change) => change.path)).toContain(kept);

    // No file names it: it goes.
    const free = service(old);
    expect((await free.extensions.preview("p", "alice--bell", add)).warnings).toEqual([]);
    await free.extensions.add("p", "alice--bell", add);
    expect(free.commits[0]!.changes.map((change) => change.path)).not.toContain(kept);
  });

  it("keeps it too when the search was cut short: no one knows whether it is used", async () => {
    const { extensions, commits } = service(await withOldBell(), { timedOut: true });
    await extensions.add("p", "alice--bell", add);
    expect(commits[0]!.changes.map((change) => change.path)).toContain(
      "packages/alice--bell/kept/muted.event.ts",
    );
  });

  it("names, before a removal, the files that still use its events", async () => {
    const project = await withBell();
    expect(
      (await service(project).extensions.previewRemoval("p", "alice--bell", remove)).warnings,
    ).toEqual([]);
    project[USER] = USES.replace("Muted", "Rung");
    const preview = await service(project).extensions.previewRemoval("p", "alice--bell", remove);
    expect(preview.warnings).toEqual([
      `${USER} still uses the event rung: it fails without the extension`,
    ]);
    expect(preview.said).toEqual([
      expect.objectContaining({ message: { code: "stillUses", path: USER, event: "rung" } }),
    ]);
  });
});

describe("an extension that works on the tables of the project (ADR 0100)", () => {
  const TYPES = "packages/db/src/table-types.ts";
  const CLIENTS = "packages/db/src/tables/clients.table.ts";
  const project = {
    ...PROJECT,
    "pnpm-workspace.yaml": "catalog:\n  drizzle-orm: 1.0.0\n  zod: ^4.6.7\n",
    "packages/db/package.json": '{ "name": "@repo/db", "dependencies": {} }\n',
    "packages/db/src/schema.ts": 'export * from "./tables/clients.table";\n',
    [CLIENTS]: `import { snakeCase, text, uuid } from "drizzle-orm/pg-core";

export const clientsTable = snakeCase.table("clients", {
  id: uuid().primaryKey(),
  courriel: text().notNull(),
  prenom: text(),
});
`,
  };
  const body = { branch: "main", apps: ["api"], settings: {} };
  const tableTypes: TableMatch[] = [
    {
      type: "users",
      table: { name: "clients" },
      name: ["prenom"],
      columns: { "alice--teams": { email: { column: "courriel" } } },
    },
    {
      type: "alice--teams:groups",
      table: { create: "groups" },
      columns: { "alice--teams": { name: { create: "name" } } },
    },
  ];
  /** The project once the extension is added, its drafts committed. */
  const added = async () => {
    const { extensions, commits } = service(project);
    await extensions.add("p", "alice--teams", { ...body, tableTypes });
    const changes = commits[0]!.changes.map(({ path, content }) => [path, content!]);
    return { ...project, ...Object.fromEntries(changes) } as Record<string, string>;
  };

  it("says what it asks for in the preview, and refuses to be added with nothing chosen", async () => {
    const { extensions, commits } = service(project);
    const preview = await extensions.preview("p", "alice--teams", body);
    expect(preview.tableTypes).toEqual([
      {
        type: "users",
        label: "Users",
        extension: null,
        unique: true,
        asked: [
          {
            extension: { key: "alice--teams", name: "teams" },
            columns: [
              {
                name: "email",
                label: "E-mail",
                kind: "text",
                optional: false,
                unique: true,
                ignoreCase: true,
              },
              {
                name: "blocked",
                label: "Blocked account",
                kind: "boolean",
                optional: true,
                unique: false,
                ignoreCase: false,
              },
            ],
          },
        ],
        tables: [],
      },
      expect.objectContaining({
        type: "alice--teams:groups",
        label: "Groups",
        extension: { key: "alice--teams", name: "teams" },
        tables: [],
      }),
    ]);
    expect(preview.said.map(({ message }) => message.code)).toEqual([
      "typeUnmatched",
      "typeUnmatched",
    ]);
    await expect(extensions.add("p", "alice--teams", body)).rejects.toMatchObject({
      response: { problem: "extension_not_added" },
    });
    expect(commits).toEqual([]);
  });

  it("writes the types, the column and the table chosen with its files", async () => {
    const preview = await service(project).extensions.preview("p", "alice--teams", {
      ...body,
      tableTypes,
    });
    expect(preview.problems).toEqual([]);
    expect(preview.tableTypes.map(({ tables }) => tables)).toEqual([
      [
        {
          table: "clients",
          id: "id",
          name: ["prenom"],
          columns: { "alice--teams": { email: "courriel" } },
        },
      ],
      [{ table: "groups", id: "id", name: [], columns: { "alice--teams": { name: "name" } } }],
    ]);
    const files = await added();
    expect(files[TYPES]).toContain('email: "courriel"');
    expect(files[CLIENTS]).toContain("uniqueIndex(");
    // Its own tables and the one created are both in the schema.
    expect(files["packages/db/src/schema.ts"]).toContain("groups.table");
    expect(files["packages/db/src/schema.ts"]).toContain("./extensions");
  });

  it("says which required column nothing answers, and what it did not ask for", async () => {
    const { extensions } = service(project);
    const preview = await extensions.preview("p", "alice--teams", {
      ...body,
      tableTypes: [
        { ...tableTypes[0]!, columns: { "alice--teams": { phone: { column: "prenom" } } } },
        tableTypes[1]!,
        { type: "bob--clubs:clubs", table: { name: "clients" }, columns: {} },
      ],
    });
    expect(preview.said.map(({ message }) => message.code).toSorted()).toEqual([
      "columnUnmatched",
      "needUnknown",
      "typeUnknown",
    ]);
  });

  it("asks again for nothing once it is there", async () => {
    const { extensions } = service(await added());
    const preview = await extensions.preview("p", "alice--teams", body);
    expect(preview.problems).toEqual([]);
    expect(preview.tableTypes[0]!.tables[0]!.columns).toEqual({
      "alice--teams": { email: "courriel" },
    });
    expect(preview.files).toEqual([]);
  });

  it("warns, whichever comes first, that a sign-in with its own accounts lets no one in any more", async () => {
    const warned = async (files: Record<string, string>, key: string, more = {}) => {
      const { said } = await service(files).extensions.preview("p", key, { ...body, ...more });
      return said.map(({ message }) => message).filter(({ code }) => code === "signInLeftOut");
    };
    const leftOut = { code: "signInLeftOut", table: "clients", name: "badge" };
    expect(await warned(await added(), "alice--badge")).toEqual([leftOut]);

    const { extensions, commits } = service(project);
    await extensions.add("p", "alice--badge", body);
    const changes = commits[0]!.changes.map(({ path, content }) => [path, content!]);
    const signed = { ...project, ...Object.fromEntries(changes) };
    expect(await warned(signed, "alice--teams", { tableTypes })).toEqual([leftOut]);
    // Another extension has nothing to do with it, and neither has a project with no such table.
    expect(await warned(await added(), "alice--hello")).toEqual([]);
    expect(await warned(project, "alice--badge")).toEqual([]);
  });

  it("no longer uses the people once the version or the settings installed ask nothing of them", async () => {
    const files = await added();
    const path = "packages/db/src/table-types.ts";
    const asking = files[path]!.replace('"alice--teams": { email', '"alice--badge": {}, $&');
    expect(asking).not.toBe(files[path]);
    const { extensions, commits } = service({ ...files, [path]: asking });
    await extensions.add("p", "alice--badge", body);
    const written = commits[0]!.changes.find((each) => each.path === path)?.content;
    expect(written).not.toContain("alice--badge");
    expect(written).toContain('"alice--teams": { email');
  });

  it("goes with its matches, leaves the columns, and keeps its table on those of the project", async () => {
    const files = await added();
    const { extensions, commits } = service(files);
    const removal = { branch: "main", deleteTables: false, withDependants: false };
    expect(await extensions.previewRemoval("p", "alice--teams", removal)).toMatchObject({
      problems: [],
    });
    await extensions.remove("p", "alice--teams", removal);
    const of = (path: string) => commits[0]!.changes.find((each) => each.path === path)?.content;
    expect(of(TYPES)).not.toContain("alice--teams");
    expect(of(TYPES)).toContain("clientsTable");
    expect(of(CLIENTS)).toBeUndefined();
    const kept = of("packages/db/src/kept/alice--teams/members.table.ts");
    expect(kept).toContain("references(() => clientsTable.id");
    expect(kept).toContain("references(() => groupsTable.id");
  });

  it("goes with what it asked before a change of its settings, which its lock no longer says", async () => {
    const files = await added();
    const lock = JSON.parse(files[LOCK_FILE]!) as { extensions: Record<string, object> };
    const {
      types: _,
      people: __,
      ...asksNothing
    } = lock.extensions["alice--teams"] as {
      types?: unknown;
      people?: unknown;
    };
    files[LOCK_FILE] = JSON.stringify({ ...lock, extensions: { "alice--teams": asksNothing } });
    const { extensions, commits } = service(files);
    const removal = { branch: "main", deleteTables: true, withDependants: false };
    await extensions.remove("p", "alice--teams", { ...removal, confirm: "alice--teams" });
    const types = commits[0]!.changes.find(({ path }) => path === TYPES)?.content;
    expect(types).toContain("clientsTable");
    expect(types).not.toContain("alice--teams");
  });
});

describe("an extension that asks for a service the project answers (ADR 0104)", () => {
  it("leaves the file of the project as it is, a draft included", async () => {
    const file = "apps/api/src/email.answer.ts";
    const lock = JSON.stringify({ version: 9, extensions: {}, services: { email: "project" } });
    const add = { branch: "main", apps: ["api"], settings: { loud: false } };
    const written = async (project: Record<string, string>, drafted?: Record<string, string>) => {
      const { extensions, commits } = service(
        { ...PROJECT, [LOCK_FILE]: lock, ...project },
        { drafted },
      );
      await extensions.add("p", "alice--hello", add);
      return commits[0]!.changes.map((change) => change.path);
    };
    // Its file to fill in, once.
    expect(await written({})).toContain(file);
    expect(await written({ [file]: "// ours\n" })).not.toContain(file);
    expect(await written({}, { [file]: "// ours, not committed\n" })).not.toContain(file);
  });

  const add = { branch: "main", apps: ["api"], settings: {} };
  const INVOICES = "alice--invoices";
  const SMTP = "alice--smtp";

  /** The project once `act` wrote its drafts. */
  async function after(
    project: Record<string, string>,
    act: (extensions: ReturnType<typeof service>["extensions"]) => Promise<unknown>,
  ) {
    const { extensions, commits } = service(project);
    await act(extensions);
    const next = { ...project };
    for (const { path, content } of commits.flatMap((commit) => commit.changes)) {
      if (content === null) delete next[path];
      else next[path] = content;
    }
    return next;
  }
  const listed = async (project: Record<string, string>) =>
    (await service(project).extensions.services("p", "main")).services;
  const CODE = { key: "project", name: null };

  it("says before the add what it asks for, new, with who answers and who can", async () => {
    const project = await after(PROJECT, (each) => each.add("p", SMTP, add));
    const preview = await service(project).extensions.preview("p", INVOICES, add);
    const smtp = { key: SMTP, name: "smtp" };
    const row = { extension: INVOICES, extensionName: "invoices", allowed: null };
    expect(preview.services).toEqual([
      { ...row, service: "email", brought: null, who: smtp, options: [smtp, CODE], unanswered: [] },
      { ...row, service: "files", brought: null, who: null, options: [CODE], unanswered: ["api"] },
    ]);
  });

  it("writes what the person allows and who they choose, in the same drafts as the add", async () => {
    const project = await after(PROJECT, (each) =>
      each.add("p", INVOICES, {
        ...add,
        allow: { [INVOICES]: ["files"] },
        services: { files: "project" },
      }),
    );
    expect(project["apps/api/src/files.answer.ts"]).toContain("files.answer({");
    const asked = { key: INVOICES, id: "alice/invoices", name: "invoices" };
    expect(await listed(project)).toEqual([
      {
        service: "email",
        brought: null,
        who: null,
        options: [CODE],
        variables: [],
        askedBy: [{ ...asked, allowed: false, unanswered: ["api"] }],
      },
      {
        service: "files",
        brought: null,
        who: CODE,
        options: [CODE],
        variables: [],
        askedBy: [{ ...asked, allowed: true, unanswered: [] }],
      },
    ]);
    // Added again, it is no longer new: what the branch says is where the person starts from.
    const again = await service(project).extensions.preview("p", INVOICES, add);
    expect(again.services.map(({ service: name, allowed }) => [name, allowed])).toEqual([
      ["email", false],
      ["files", true],
    ]);
  });

  it("leaves the other applications as they are, the file filled in there included", async () => {
    const both = {
      ...PROJECT,
      "apps/worker/package.json": PROJECT["apps/api/package.json"]!,
      "apps/worker/src/app.module.ts": APP_MODULE,
    };
    let project = await after(both, (each) => each.add("p", SMTP, { ...add, apps: ["worker"] }));
    project = await after(project, (each) =>
      each.setServices("p", { branch: "main", services: { files: "project" } }),
    );
    const file = "apps/worker/src/files.answer.ts";
    expect(project[file]).toContain("files.answer({");
    project[file] = "// ours\n";
    const next = await after(project, (each) =>
      each.add("p", INVOICES, { ...add, allow: { [INVOICES]: ["files", "email"] } }),
    );
    expect(next[file]).toBe("// ours\n");
    expect(next["apps/api/src/files.answer.ts"]).toContain("files.answer({");
    expect((await listed(next)).flatMap((each) => each.askedBy)).toEqual([
      // SMTP is in the other application only.
      expect.objectContaining({ allowed: true, unanswered: ["api"] }),
      expect.objectContaining({ allowed: true, unanswered: [] }),
    ]);
  });

  it("names the variables of the extension that answers, and none once no one does (#2018)", async () => {
    let project = await after(PROJECT, (each) => each.add("p", SMTP, add));
    project = await after(project, (each) => each.add("p", INVOICES, add));
    project = await after(project, (each) =>
      each.setServices("p", { branch: "main", services: { email: SMTP } }),
    );
    const variables = async () =>
      (await listed(project)).map((each) => [each.service, each.variables]);
    expect(await variables()).toEqual([
      ["email", ["SMTP_HOST"]],
      ["files", []],
    ]);
    project = await after(project, (each) =>
      each.setServices("p", { branch: "main", services: { email: null } }),
    );
    expect(await variables()).toEqual([
      ["email", []],
      ["files", []],
    ]);
  });

  it("treats a service an extension brings as those of the tool, and says who brings it", async () => {
    const PAYMENT = "alice--payment.payment";
    const brought = { id: "alice/payment", name: "payment", label: "Payments" };
    const { services } = await service(PROJECT).extensions.preview("p", "alice--shop", add);
    expect(services).toEqual([
      expect.objectContaining({ service: PAYMENT, brought, allowed: null, unanswered: ["api"] }),
    ]);

    let project = await after(PROJECT, (each) =>
      each.add("p", "alice--shop", { ...add, allow: { "alice--shop": [PAYMENT] } }),
    );
    project = await after(project, (each) =>
      each.setServices("p", { branch: "main", services: { [PAYMENT]: "project" } }),
    );
    expect(await listed(project)).toEqual([
      expect.objectContaining({
        service: PAYMENT,
        brought,
        who: CODE,
        askedBy: [expect.objectContaining({ allowed: true, unanswered: [] })],
      }),
    ]);
    // Filled in, it is never written again.
    const file = `apps/api/src/${PAYMENT}.answer.ts`;
    expect(project[file]).toContain("payment.answer({");
    const filled = { ...project, [file]: "// ours\n" };
    const next = await after(filled, (each) => each.add("p", SMTP, add));
    expect(next[file]).toBe("// ours\n");
  });

  it("waits for the agreement when the add says nothing of it", async () => {
    const project = await after(PROJECT, (each) => each.add("p", INVOICES, add));
    expect((await listed(project)).flatMap((each) => each.askedBy)).toEqual([
      expect.objectContaining({ allowed: false }),
      expect.objectContaining({ allowed: false }),
    ]);
  });

  it("changes who answers and who may use a service, as drafts, and refuses what cannot be", async () => {
    let project = await after(PROJECT, (each) => each.add("p", SMTP, add));
    project = await after(project, (each) => each.add("p", INVOICES, add));
    project = await after(project, (each) =>
      each.setServices("p", {
        branch: "main",
        services: { email: null },
        allow: { [INVOICES]: ["email"] },
      }),
    );
    const [email] = await listed(project);
    expect(email).toMatchObject({ who: null, askedBy: [{ allowed: true, unanswered: ["api"] }] });

    const { extensions, commits } = service(project);
    for (const body of [
      { services: { files: SMTP } },
      { allow: { [INVOICES]: ["ai" as const] } },
    ]) {
      await expect(extensions.setServices("p", { branch: "main", ...body })).rejects.toMatchObject({
        response: { problem: "services_not_changed" },
      });
    }
    const guarded = service(project, { protectedBranch: "main" }).extensions;
    await expect(
      guarded.setServices("p", { branch: "main", services: { email: SMTP } }),
    ).rejects.toMatchObject({ problem: "branch_protected" });
    expect(commits).toEqual([]);
  });

  it("names, before the removal of who answers, the extensions left with no answer", async () => {
    let project = await after(PROJECT, (each) => each.add("p", SMTP, add));
    project = await after(project, (each) =>
      each.add("p", INVOICES, { ...add, allow: { [INVOICES]: ["email"] } }),
    );
    const preview = await service(project).extensions.previewRemoval("p", SMTP, {
      branch: "main",
      deleteTables: false,
      withDependants: false,
    });
    expect(preview.warnings).toEqual([expect.stringContaining("alice/invoices")]);
  });
});
