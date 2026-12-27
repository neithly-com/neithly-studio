import { describe, expect, it } from "vitest";

import { LOCK_FILE, planOverrides, readLock } from "./apply";
import { extensionSchema } from "./extension";
import type { LockedOverride } from "./lock";
import { carryOverrides, type OpenRoute } from "./route-overrides";
import { applied, install, KEY } from "./workflows.fixture";

// What the project changed on the routes of an extension, through an update of it.

const ROLE = { role: "admin" };
const LIMIT = { requests: 3, seconds: 60 };
const at = (...keys: string[]) =>
  keys.map((key) => ({ method: key.split(" ")[0]!, path: key.split(" ")[1]!, file: "" }));

const file = (path: string) => ({
  "src/one.route.ts": `import { route } from "@neithly-com/sdk";\nexport default route.get("${path}", { access: "public" }, () => 1);\n`,
});

const textOf = () => undefined;

/** The overrides over the routes of a new plan; the one installed had those of `before`, and `more`. */
const carry = (
  before: Record<string, LockedOverride>,
  routes: string[],
  { more = [], open }: { more?: string[]; open?: Record<string, OpenRoute> } = {},
) =>
  carryOverrides(before, {
    routes: at(...routes),
    installed: at(...Object.keys(before), ...more),
    textOf: () => 'route.get("/x", { access: "public" }, () => 1)',
    ...(open ? { open } : {}),
  });

describe("what the project changed on a route", () => {
  it("follows it whole when only its parameters are renamed", () => {
    const own = { path: "/bought/:id/:line", access: ROLE, rateLimit: LIMIT };
    const { overrides, closed, warnings } = carry({ "GET /orders/:id/:line": own }, [
      "GET /orders/:orderId/:id",
      "GET /orders",
    ]);
    // Each parameter by its place: the handler reads the new names.
    expect(overrides).toEqual({
      "GET /orders/:orderId/:id": { ...own, path: "/bought/:orderId/:id" },
    });
    expect(closed).toEqual([]);
    expect(warnings).toEqual([
      "GET /orders/:id/:line is now GET /orders/:orderId/:id: what the project changed on it is kept",
    ]);
  });

  const lost: [string, string[]][] = [
    ["another method", ["POST /orders/:id"]],
    ["another path", ["GET /purchases/:id"]],
    ["one more parameter", ["GET /orders/:id/:line"]],
    ["two routes it could be", ["GET /orders/:orderId", "GET /Orders/:key"]],
  ];
  it.each(lost)("closes what may replace it, for %s", (_, routes) => {
    const before = { "GET /orders/:id": { access: ROLE } };
    const { overrides, closed } = carry(before, routes);
    expect(closed).toEqual(
      routes.map((route) => ({ route, from: "GET /orders/:id", own: "public", access: ROLE })),
    );
    expect(overrides).toEqual({
      ...before,
      ...Object.fromEntries(routes.map((route) => [route, { access: "closed" }])),
    });
  });

  it("goes by what the person chose for each route", () => {
    const before = { "GET /a": { path: "/x", access: ROLE, rateLimit: LIMIT } };
    const { overrides } = carry(before, ["GET /b", "GET /c", "GET /d"], {
      open: { "GET /b": "before", "GET /c": "extension" },
    });
    // The path stays with the route it was given to.
    expect(overrides).toEqual({
      ...before,
      "GET /b": { access: ROLE, rateLimit: LIMIT },
      "GET /d": { access: "closed" },
    });
  });

  it.each([
    ['route.get("/b", { access: "key" }, () => ({ access: "public" }))', "key"],
    ['// access: "public"\nexport default defineRoute({ path: "/b", access: "user" });', "user"],
    ['defineRoute({ path: "/b", access: { role: "admin" } })', null],
    ['const access = "key";\nroute.get("/b", { access }, () => 1)', null],
    [undefined, null],
  ])("says who its author lets in, when its file says it in one word: %s", (text, own) => {
    const { closed } = carryOverrides(
      { "GET /a": { access: ROLE } },
      { routes: at("GET /b"), installed: at("GET /a"), textOf: () => text },
    );
    expect(closed[0]?.own).toBe(own);
  });

  it("says beside each route the one it is most like", () => {
    const { closed } = carry(
      {
        "GET /orders/history": { access: "key" },
        "POST /orders/:id/receipt": { rateLimit: LIMIT },
      },
      ["POST /orders/:key/send-receipt", "GET /orders/archive"],
    );
    expect(closed).toEqual([
      {
        route: "POST /orders/:key/send-receipt",
        from: "POST /orders/:id/receipt",
        own: "public",
        rateLimit: LIMIT,
      },
      { route: "GET /orders/archive", from: "GET /orders/history", own: "public", access: "key" },
    ]);
  });

  it("closes neither the routes already there nor one whose parameters alone are renamed", () => {
    const { closed } = carry(
      { "GET /a": { access: "key" } },
      ["GET /there", "GET /items/:itemId", "GET /new"],
      { more: ["GET /there", "GET /items/:id"] },
    );
    expect(closed.map(({ route }) => route)).toEqual(["GET /new"]);
  });

  it("closes nothing for a path alone, nor for a route that went with an earlier plan", () => {
    expect(carry({ "GET /a": { path: "/x" } }, ["GET /b"]).closed).toEqual([]);
    const sleeping = { "GET /a": { access: ROLE } };
    const later = carryOverrides(sleeping, { routes: at("GET /b"), installed: at(), textOf });
    expect(later).toEqual({ overrides: sleeping, warnings: [], closed: [] });
  });

  it("waits for a route that goes, and is there when it comes back", () => {
    const before = { "GET /a": { access: ROLE, rateLimit: null } };
    const without = carry(before, []);
    expect(without.warnings).toEqual([
      "GET /a is gone from this version: what the project changed on it is kept, in case it comes back",
    ]);
    const back = carryOverrides(without.overrides, { routes: at("GET /a"), installed: [], textOf });
    expect(back).toEqual({ overrides: before, warnings: [], closed: [] });
  });

  it("keeps the path given to a route in the names its parameters now have", () => {
    const own = { "GET /orders/:id": { path: "/bought" } };
    expect(carry(own, ["GET /orders/:orderId"])).toMatchObject({
      overrides: { "GET /orders/:orderId": { path: "/bought" } },
    });
  });
});

describe("an update of an extension", () => {
  const once = install(file("/orders/:id")).after;
  const project = applied(
    once,
    planOverrides({
      slug: KEY,
      overrides: { "GET /orders/:id": { path: "/bought/:id", access: ROLE, rateLimit: LIMIT } },
      projectFile: (path) => once[path],
      sdkFiles: [{ path: "src/index.ts", content: "export {};\n" }],
    }).changes,
  );
  const extension = extensionSchema.parse({
    manifest: 2,
    kind: "module",
    id: "acme/stripe",
    name: "Stripe",
    version: "2.0.0",
    targets: ["nestjs"],
  });

  it("writes a renamed route with its restricted access, in the lock and in the application", () => {
    const { after, closedRoutes } = install(file("/orders/:orderId"), project, { extension });
    const kept = { path: "/bought/:orderId", access: ROLE, rateLimit: LIMIT };
    expect(readLock(after[LOCK_FILE]).extensions[KEY]?.overrides).toEqual({
      "GET /orders/:orderId": kept,
    });
    expect(after["apps/api/src/extensions.ts"]).toContain(JSON.stringify(kept));
    expect(closedRoutes).toEqual([]);
  });

  it("keeps a route closed, in a lock that a tool from before refuses", () => {
    const closed = applied(
      once,
      planOverrides({
        slug: KEY,
        overrides: { "GET /orders/:id": { access: "closed" } },
        projectFile: (path) => once[path],
        sdkFiles: [{ path: "src/index.ts", content: "export {};\n" }],
      }).changes,
    );
    const { after, closedRoutes } = install(file("/orders/:orderId"), closed, { extension });
    const lock = readLock(after[LOCK_FILE]);
    expect(lock.version).toBe(14);
    expect(lock.extensions[KEY]?.overrides).toEqual({
      "GET /orders/:orderId": { access: "closed" },
    });
    expect(after["apps/api/src/extensions.ts"]).toContain('{"access":"closed"}');
    expect(closedRoutes).toEqual([]);
  });

  it("is refused when the path the project gave is the one of another route, whatever its names", () => {
    const own = file("/orders/:orderId");
    const files = { ...own, "src/two.route.ts": file("/bought/:key")["src/one.route.ts"] };
    expect(install(files, project, { extension }).problems).toEqual([
      "GET /bought/:key and GET /orders/:orderId would both answer GET /bought/:key",
    ]);
  });

  it("leaves to its author two routes at one address that no path of the project made", () => {
    const files = {
      ...file("/orders/:id"),
      "src/two.route.ts": file("/orders/:key")["src/one.route.ts"],
    };
    expect(install(files, once, { extension }).problems).toEqual([]);
  });

  it("closes the route that may replace one with settings, in the lock and in the application", () => {
    const files = file("/purchases/:id");
    const { after, closedRoutes, lock } = install(files, project, { extension });
    expect(lock.extensions[KEY]?.overrides).toMatchObject({
      "GET /purchases/:id": { access: "closed" },
    });
    expect(after["apps/api/src/extensions.ts"]).toContain(
      '"GET /purchases/:id":{"access":"closed"}',
    );
    const from = { from: "GET /orders/:id", own: "public", access: ROLE, rateLimit: LIMIT };
    expect(closedRoutes).toEqual([
      { key: KEY, routes: [{ route: "GET /purchases/:id", ...from }] },
    ]);
  });

  it("keeps the settings of a route that went when a person changes the others", () => {
    const { after } = install(file("/purchases/:id"), project, { extension });
    const { lock, problems } = planOverrides({
      slug: KEY,
      overrides: { "GET /purchases/:id": { access: "key" } },
      projectFile: (path) => after[path],
      sdkFiles: [{ path: "src/index.ts", content: "export {};\n" }],
    });
    expect(problems).toEqual([]);
    expect(lock.extensions[KEY]?.overrides).toEqual({
      "GET /orders/:id": { path: "/bought/:id", access: ROLE, rateLimit: LIMIT },
      "GET /purchases/:id": { access: "key" },
    });
  });
});

describe("the settings of the elements of an extension", () => {
  const extension = (optional: string[], version = "2.0.0") =>
    extensionSchema.parse({
      manifest: 2,
      kind: "module",
      id: "acme/stripe",
      name: "Stripe",
      version,
      targets: ["nestjs"],
      optional,
    });
  const before = install(file("/orders/:id"), undefined, {
    extension: extension(["route:GET /orders/:id"], "1.0.0"),
    off: ["route:GET /orders/:id"],
  });
  const offIn = (files: Record<string, string>, optional: string[]) =>
    install(files, before.after, { extension: extension(optional) }).lock.extensions[KEY]?.off;

  it("follow a route under its new parameter names", () => {
    expect(before.lock.extensions[KEY]?.off).toEqual(["route:GET /orders/:id"]);
    const files = file("/orders/:orderId");
    expect(offIn(files, ["route:GET /orders/:orderId"])).toEqual(["route:GET /orders/:orderId"]);
  });

  it("go with an element the version has no more, or needs", () => {
    expect(offIn(file("/purchases/:id"), ["route:GET /purchases/:id"])).toBeUndefined();
    expect(offIn(file("/orders/:orderId"), [])).toBeUndefined();
  });
});
