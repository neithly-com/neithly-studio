import { describe, expect, it } from "vitest";

import type { LockedOverride } from "./lock";
import { carryOverrides, type OpenRoute, settingsLost } from "./route-overrides";

// What the project changed on the routes of an extension, through an update of it.

const ROLE = { role: "admin" };
const LIMIT = { requests: 3, seconds: 60 };
const at = (...keys: string[]) =>
  keys.map((key) => ({ method: key.split(" ")[0]!, path: key.split(" ")[1]!, file: "" }));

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
    [
      '// route.get("/x", { access: "key" })\nroute.get("/b", { access: "public" }, () => 1)',
      "public",
    ],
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

  it("closes nothing for a path alone", () => {
    expect(carry({ "GET /a": { path: "/x" } }, ["GET /b"]).closed).toEqual([]);
  });

  it("closes what arrives as long as the settings of a route that went wait", () => {
    const waiting = { "GET /a": { access: ROLE } };
    const later = carryOverrides(waiting, { routes: at("GET /b"), installed: at(), textOf });
    expect(later.closed).toEqual([{ route: "GET /b", from: "GET /a", own: null, access: ROLE }]);
    expect(later.overrides).toEqual({ ...waiting, "GET /b": { access: "closed" } });
  });

  it("closes what arrives when the settings lost are those of another extension", () => {
    const { closed, overrides } = carryOverrides(
      {},
      { routes: at("GET /a"), installed: [], textOf, elsewhere: { "GET /a": { access: "key" } } },
    );
    expect(closed).toEqual([{ route: "GET /a", from: "GET /a", own: null, access: "key" }]);
    expect(overrides).toEqual({ "GET /a": { access: "closed" } });
  });

  it("waits for a route that goes, and is there when it comes back", () => {
    const before = { "GET /a": { access: ROLE, rateLimit: null } };
    const without = carry(before, []);
    expect(without.warnings).toEqual([
      "GET /a is gone from this version: what the project changed on it is kept, in case it comes back",
    ]);
    const back = carryOverrides(without.overrides, { routes: at("GET /a"), installed: [], textOf });
    expect(back).toEqual({
      overrides: before,
      warnings: ["GET /a is back, with what the project had changed on it"],
      closed: [],
    });
  });

  it("closes a route that comes back while another with settings goes, its own offered", () => {
    const before = {
      "GET /a": { access: ROLE },
      "GET /b": { path: "/x", access: "public", rateLimit: LIMIT },
    } as const;
    const plan = { routes: at("GET /b"), installed: at("GET /a"), textOf };
    const { closed, overrides } = carryOverrides(before, plan);
    expect(closed).toEqual([
      { route: "GET /b", from: "GET /b", own: null, access: "public", rateLimit: LIMIT },
    ]);
    expect(overrides).toEqual({
      "GET /a": { access: ROLE },
      "GET /b": { path: "/x", access: "closed", rateLimit: LIMIT },
    });
    const own = carryOverrides(before, { ...plan, open: { "GET /b": "extension" } }).overrides;
    expect(own["GET /b"]).toEqual({ path: "/x" });
  });

  it("takes the settings of the route renamed, not those that waited under its new name", () => {
    const before = { "GET /a/:x": { access: "public" }, "GET /a/:id": { access: ROLE } } as const;
    const { overrides, closed } = carryOverrides(before, {
      routes: at("GET /a/:x"),
      installed: at("GET /a/:id"),
      textOf,
    });
    expect(overrides).toEqual({ "GET /a/:x": { access: ROLE } });
    expect(closed).toEqual([]);
  });

  it("keeps the path given to a route in the names its parameters now have", () => {
    const own = { "GET /orders/:id": { path: "/bought" } };
    expect(carry(own, ["GET /orders/:orderId"])).toMatchObject({
      overrides: { "GET /orders/:orderId": { path: "/bought" } },
    });
  });
});

describe("the settings the project loses with the routes of an update", () => {
  // They close what arrives in the other extensions of the same update: a route that stays, or only
  // renames its parameters, must not.
  it("are those of the routes that go, not of the routes that stay or are renamed", () => {
    const overrides = {
      "GET /stays": { access: ROLE },
      "GET /orders/:id": { access: ROLE },
      "GET /goes": { access: ROLE, rateLimit: LIMIT, path: "/bought" },
      "GET /moved": { path: "/elsewhere" },
      "GET /never-installed": { access: ROLE },
    };
    const installed = at("GET /stays", "GET /orders/:id", "GET /goes", "GET /moved");

    expect(settingsLost(overrides, installed, at("GET /stays", "GET /orders/:orderId"))).toEqual({
      "GET /goes": { access: ROLE, rateLimit: LIMIT },
    });
  });
});
