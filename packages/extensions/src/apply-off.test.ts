import { describe, expect, it } from "vitest";

import { type InstallInput, LOCK_FILE, planInstall, readLock } from "./apply";
import { lockOf, planElements, withoutElements, workflowSlug } from "./elements";
import { extensionSchema } from "./extension";
import { lockText } from "./lock";
import { planSchema } from "./plan";

// The elements of an extension the developer turns off one by one (ADR 0097): the lock keeps the
// ones that are off, the tool leaves them out of what it writes, and an update goes on from there.

const PROJECT: Record<string, string> = {
  "pnpm-workspace.yaml": `packages:\n  - apps/*\n  - packages/*\n\ncatalog:\n  zod: ^4.6.7\n`,
  "apps/api/package.json": `${JSON.stringify({ name: "api", dependencies: { zod: "catalog:" } })}\n`,
  "apps/api/src/app.module.ts": `import { Module } from "@nestjs/common";\n\n@Module({ imports: [] })\nexport class AppModule {}\n`,
  "apps/api/.env.example": "PORT=3000\n",
};
const FILES: Record<string, string> = {
  "src/login.route.ts": "export default 1;\n",
  "src/register.route.ts": "export default 2;\n",
  "src/password.ts": "export const hash = 1;\n",
  "src/reset.ts": "export const reset = 1;\n",
};
const OPTIONAL = ["route:POST /auth/register", "env:AUTH_RESET_URL", "file:src/reset.ts"];

const extension = (optional: string[] | undefined = OPTIONAL, version = "1.0.0") =>
  extensionSchema.parse({
    manifest: 2,
    kind: "module",
    id: "acme/auth",
    name: "Auth",
    version,
    targets: ["nestjs"],
    ...(optional === undefined ? {} : { optional }),
  });

const plan = (more: unknown[] = []) =>
  planSchema.parse({
    plan: 1,
    settings: {},
    operations: [
      { op: "files", paths: Object.keys(FILES) },
      { op: "env", name: "AUTH_SECRET", secret: true },
      { op: "env", name: "AUTH_RESET_URL", default: "http://localhost" },
      {
        op: "route",
        method: "POST",
        path: "/auth/login",
        file: "src/login.route.ts",
      },
      {
        op: "route",
        method: "POST",
        path: "/auth/register",
        file: "src/register.route.ts",
      },
      ...more,
    ],
  });

function install(project: Record<string, string>, more: Partial<InstallInput> = {}) {
  return planInstall({
    extension: extension(),
    plan: plan(),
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

const KEY = "acme--auth";

describe("the elements of a plan", () => {
  it("names each one by its kind and what makes it unique, the free files last", () => {
    expect(planElements(plan()).map(({ id }) => id)).toEqual([
      "env:AUTH_SECRET",
      "env:AUTH_RESET_URL",
      "route:POST /auth/login",
      "route:POST /auth/register",
      "file:src/password.ts",
      "file:src/reset.ts",
    ]);
  });

  it("locks everything the author did not declare optional", () => {
    const optional = new Set(OPTIONAL);
    const lockedIds = planElements(plan())
      .filter((element) => lockOf(plan(), element, optional) !== undefined)
      .map(({ id }) => id);
    expect(lockedIds).toEqual([
      "env:AUTH_SECRET",
      "route:POST /auth/login",
      "file:src/password.ts",
    ]);
  });

  it("locks a workflow a call runs, whatever the author says, and an event", () => {
    const withWorkflow = plan([
      { op: "workflow", file: "src/new-person.workflow.ts", label: "New person" },
      { op: "workflow", file: "src/other.workflow.ts", label: "Other" },
      { op: "event", file: "src/paid.event.ts", label: "Paid" },
      { op: "call", workflow: "new-person" },
    ]);
    const optional = new Set(planElements(withWorkflow).map(({ id }) => id));
    const reasons = Object.fromEntries(
      planElements(withWorkflow)
        .filter(({ kind }) => kind === "workflow" || kind === "event")
        .map((element) => [element.id, lockOf(withWorkflow, element, optional)]),
    );
    expect(reasons).toEqual({
      "workflow:src/new-person.workflow.ts": "called",
      "workflow:src/other.workflow.ts": undefined,
      "event:src/paid.event.ts": "event",
    });
    expect(workflowSlug("src/workflows/new-person.workflow.ts")).toBe("new-person");
  });

  it("leaves a file out only when no other operation names it", () => {
    const left = withoutElements(
      plan(),
      new Set(["route:POST /auth/register", "file:src/reset.ts"]),
    );
    expect(left.operations[0]).toEqual({
      op: "files",
      paths: ["src/login.route.ts", "src/password.ts"],
    });
    expect(
      left.operations.some((each) => each.op === "route" && each.path === "/auth/register"),
    ).toBe(false);
  });
});

describe("a file several elements name", () => {
  const shared = planSchema.parse({
    plan: 1,
    settings: {},
    operations: [
      { op: "files", paths: ["src/two.table.ts", "src/hook.ts"] },
      { op: "table", name: "acme_a", file: "src/two.table.ts" },
      { op: "table", name: "acme_b", file: "src/two.table.ts" },
      { op: "check", file: "src/hook.ts" },
      { op: "route", method: "GET", path: "/x", file: "src/hook.ts" },
    ],
  });

  it("keeps it while one of them stays, and drops it with the last", () => {
    const paths = (off: string[]) =>
      withoutElements(shared, new Set(off)).operations.flatMap((each) =>
        each.op === "files" ? each.paths : [],
      );
    expect(paths(["table:acme_a"])).toEqual(["src/two.table.ts", "src/hook.ts"]);
    expect(paths(["table:acme_a", "table:acme_b"])).toEqual(["src/hook.ts"]);
    // A check names the file of a route: it is copied even when the route is off.
    expect(paths(["route:GET /x"])).toEqual(["src/two.table.ts", "src/hook.ts"]);
  });
});

describe("turning elements off at the install", () => {
  it("writes neither the files nor the variables of what is off, and the lock says so", () => {
    const result = install(PROJECT, {
      off: ["route:POST /auth/register", "env:AUTH_RESET_URL", "file:src/reset.ts"],
    });
    expect(result.problems).toEqual([]);
    const after = applied(PROJECT, result.changes);

    expect(after[`packages/${KEY}/src/login.route.ts`]).toBeDefined();
    expect(after[`packages/${KEY}/src/register.route.ts`]).toBeUndefined();
    expect(after[`packages/${KEY}/src/reset.ts`]).toBeUndefined();
    expect(after["apps/api/src/extensions.ts"]).not.toContain("register.route");
    expect(after["apps/api/.env.example"]).toContain("AUTH_SECRET=");
    expect(after["apps/api/.env.example"]).not.toContain("AUTH_RESET_URL");

    const locked = readLock(after[LOCK_FILE]).extensions[KEY]!;
    expect(locked.off).toEqual([
      "env:AUTH_RESET_URL",
      "file:src/reset.ts",
      "route:POST /auth/register",
    ]);
    expect(locked.files).not.toContain("src/register.route.ts");
    expect(locked.env.map(({ name }) => name)).toEqual(["AUTH_SECRET"]);
  });

  it("writes everything when nothing is off, and the lock keeps no list", () => {
    const result = install(PROJECT);
    const after = applied(PROJECT, result.changes);
    expect(after[`packages/${KEY}/src/register.route.ts`]).toBeDefined();
    expect(readLock(after[LOCK_FILE]).extensions[KEY]!.off).toBeUndefined();
  });

  it("goes up to the lock version that says what is off, which a tool from before refuses", () => {
    const off = ["route:POST /auth/register"];
    const lock = readLock(applied(PROJECT, install(PROJECT, { off }).changes)[LOCK_FILE]);
    expect(JSON.parse(lockText(lock)).version).toBe(11);
    expect(
      JSON.parse(lockText(readLock(applied(PROJECT, install(PROJECT).changes)[LOCK_FILE]))).version,
    ).toBeLessThan(9);
  });

  it("refuses an element the author did not declare optional, and says why", () => {
    const result = install(PROJECT, { off: ["route:POST /auth/login"] });
    expect(result.changes).toEqual([]);
    expect(result.problems).toEqual(["route:POST /auth/login cannot be turned off: Auth needs it"]);
  });

  it("refuses an element the extension does not have", () => {
    const result = install(PROJECT, { off: ["route:GET /nothing"] });
    expect(result.problems).toEqual(["route:GET /nothing is not an element of acme/auth"]);
  });
});

describe("what an element that is off takes with it, at the install", () => {
  const linked: Record<string, string> = {
    ...FILES,
    "src/register.route.ts": `import { reset } from "./reset";\nexport default reset;\n`,
    "src/reset.ts": `export const reset = process.env.AUTH_RESET_URL;\n`,
  };

  it("leaves out the file and the variable only the route used, and keeps only the choice in the lock", () => {
    const result = install(PROJECT, {
      off: ["route:POST /auth/register"],
      extensionFile: (path) => linked[path],
    });
    expect(result.problems).toEqual([]);
    const after = applied(PROJECT, result.changes);
    expect(after[`packages/${KEY}/src/reset.ts`]).toBeUndefined();
    expect(after["apps/api/.env.example"]).not.toContain("AUTH_RESET_URL");
    const locked = readLock(after[LOCK_FILE]).extensions[KEY]!;
    expect(locked.off).toEqual(["route:POST /auth/register"]);
    expect(locked.files).not.toContain("src/reset.ts");
    expect(locked.env.map(({ name }) => name)).toEqual(["AUTH_SECRET"]);
  });

  it("brings them back with the route", () => {
    const first = applied(
      PROJECT,
      install(PROJECT, {
        off: ["route:POST /auth/register"],
        extensionFile: (path) => linked[path],
      }).changes,
    );
    const again = applied(
      first,
      install(first, { off: [], extensionFile: (path) => linked[path] }).changes,
    );
    expect(again[`packages/${KEY}/src/reset.ts`]).toBeDefined();
    expect(again["apps/api/.env.example"]).toContain("AUTH_RESET_URL");
  });
});

describe("turning elements off at an update", () => {
  const first = applied(PROJECT, install(PROJECT, { off: ["route:POST /auth/register"] }).changes);

  it("keeps what the lock says off when the update does not ask", () => {
    const result = install(first, { extension: extension(OPTIONAL, "1.1.0") });
    expect(result.problems).toEqual([]);
    const after = applied(first, result.changes);
    expect(after[`packages/${KEY}/src/register.route.ts`]).toBeUndefined();
    expect(readLock(after[LOCK_FILE]).extensions[KEY]!.off).toEqual(["route:POST /auth/register"]);
  });

  it("turns them all on again when the update asks for none", () => {
    const result = install(first, { off: [] });
    const after = applied(first, result.changes);
    expect(after[`packages/${KEY}/src/register.route.ts`]).toBe("export default 2;\n");
    expect(readLock(after[LOCK_FILE]).extensions[KEY]!.off).toBeUndefined();
  });

  it("arrives with a new element turned on, and forgets one the version drops", () => {
    const next = plan([{ op: "route", method: "GET", path: "/auth/me", file: "src/me.route.ts" }]);
    const dropped = planSchema.parse({
      ...next,
      operations: next.operations
        .filter((each) => each.op !== "route" || each.path !== "/auth/register")
        .map((each) =>
          each.op === "files" ? { ...each, paths: [...each.paths, "src/me.route.ts"] } : each,
        ),
    });
    const result = install(first, {
      plan: dropped,
      extensionFile: (path) => ({ ...FILES, "src/me.route.ts": "export default 3;\n" })[path],
    });
    expect(result.problems).toEqual([]);
    const after = applied(first, result.changes);
    expect(after[`packages/${KEY}/src/me.route.ts`]).toBe("export default 3;\n");
    expect(readLock(after[LOCK_FILE]).extensions[KEY]!.off).toBeUndefined();
  });

  it("turns an element back on when a version makes it required", () => {
    const result = install(first, { extension: extension([], "1.2.0") });
    expect(result.problems).toEqual([]);
    const after = applied(first, result.changes);
    expect(after[`packages/${KEY}/src/register.route.ts`]).toBeDefined();
    expect(readLock(after[LOCK_FILE]).extensions[KEY]!.off).toBeUndefined();
  });
});
