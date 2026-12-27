import { describe, expect, it } from "vitest";

import { type InstallInput, LOCK_FILE, planInstall, readLock } from "./apply";
import { extensionSchema } from "./extension";
import { lockText } from "./lock";
import { planSchema } from "./plan";

// The choice of elements one by one was withdrawn (ADR 0097, "Not retained"). A lock an older tool
// wrote may still have `off`: the next update closes the routes in it, so that none comes back
// unseen, and forgets the rest. Nothing writes `off` any more.

const PROJECT: Record<string, string> = {
  "pnpm-workspace.yaml": `packages:\n  - apps/*\n  - packages/*\n\ncatalog:\n  zod: ^4.6.7\n`,
  "apps/api/package.json": `${JSON.stringify({ name: "api", dependencies: { zod: "catalog:" } })}\n`,
  "apps/api/src/app.module.ts": `import { Module } from "@nestjs/common";\n\n@Module({ imports: [] })\nexport class AppModule {}\n`,
  "apps/api/.env.example": "PORT=3000\n",
};
const FILES: Record<string, string> = {
  "src/login.route.ts": "export default 1;\n",
  "src/register.route.ts": "export default 2;\n",
};
const KEY = "acme--auth";

const extension = extensionSchema.parse({
  manifest: 2,
  kind: "module",
  id: "acme/auth",
  name: "Auth",
  version: "1.0.0",
  targets: ["nestjs"],
});
const plan = planSchema.parse({
  plan: 1,
  settings: {},
  operations: [
    { op: "files", paths: Object.keys(FILES) },
    { op: "route", method: "POST", path: "/auth/login", file: "src/login.route.ts" },
    { op: "route", method: "POST", path: "/auth/register", file: "src/register.route.ts" },
  ],
});

function install(project: Record<string, string>, more: Partial<InstallInput> = {}) {
  return planInstall({
    extension,
    plan,
    settings: {},
    apps: [{ folder: "api", kind: "nestjs" }],
    source: { repository: "acme/auth", folder: "", commit: "c".repeat(40) },
    extensionFile: (path) => FILES[path],
    projectFile: (path) => project[path],
    sdkFiles: [{ path: "src/index.ts", content: "export {};\n" }],
    ...more,
  });
}

function applied(
  project: Record<string, string>,
  changes: { path: string; content: string | null }[],
) {
  const next = { ...project };
  for (const { path, content } of changes) {
    if (content === null) delete next[path];
    else next[path] = content;
  }
  return next;
}

/** The project as an older tool left it: the extension installed, with `off` in its lock entry. */
function withOff(off: string[]) {
  const first = applied(PROJECT, install(PROJECT).changes);
  const lock = readLock(first[LOCK_FILE]);
  lock.extensions[KEY] = { ...lock.extensions[KEY]!, off };
  return { ...first, [LOCK_FILE]: lockText(lock) };
}

describe("a lock that still has elements turned off", () => {
  it("closes the routes in it at the next update, and writes no `off`", () => {
    const project = withOff(["route:POST /auth/register"]);
    const result = install(project);
    expect(result.problems).toEqual([]);
    const locked = readLock(applied(project, result.changes)[LOCK_FILE]).extensions[KEY]!;
    expect(locked.off).toBeUndefined();
    expect(locked.overrides).toEqual({ "POST /auth/register": { access: "closed" } });
  });

  it("keeps what the project chose on that route, rather than closing it", () => {
    const project = withOff(["route:POST /auth/register"]);
    const lock = readLock(project[LOCK_FILE]);
    lock.extensions[KEY]!.overrides = { "POST /auth/register": { access: "key" } };
    const result = install({ ...project, [LOCK_FILE]: lockText(lock) });
    const locked = readLock(
      applied({ ...project, [LOCK_FILE]: lockText(lock) }, result.changes)[LOCK_FILE],
    ).extensions[KEY]!;
    expect(locked.overrides).toEqual({ "POST /auth/register": { access: "key" } });
  });

  it("closes a route that has only a rate limit set, and keeps the limit", () => {
    const project = withOff(["route:POST /auth/register"]);
    const lock = readLock(project[LOCK_FILE]);
    lock.extensions[KEY]!.overrides = {
      "POST /auth/register": { rateLimit: { requests: 5, seconds: 60 } },
    };
    const text = lockText(lock);
    const result = install({ ...project, [LOCK_FILE]: text });
    const locked = readLock(applied({ ...project, [LOCK_FILE]: text }, result.changes)[LOCK_FILE])
      .extensions[KEY]!;
    expect(locked.overrides?.["POST /auth/register"]?.access).toBe("closed");
    expect(locked.overrides?.["POST /auth/register"]?.rateLimit).toEqual({
      requests: 5,
      seconds: 60,
    });
  });

  it("forgets what is not a route", () => {
    const project = withOff(["file:src/reset.ts", "env:AUTH_RESET_URL"]);
    const result = install(project);
    const locked = readLock(applied(project, result.changes)[LOCK_FILE]).extensions[KEY]!;
    expect(locked.off).toBeUndefined();
    expect(locked.overrides).toEqual({});
  });
});
