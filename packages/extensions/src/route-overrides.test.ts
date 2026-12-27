import { describe, expect, it } from "vitest";

import { LOCK_FILE, planOverrides, readLock } from "./apply";
import { extensionSchema } from "./extension";
import type { LockedOverride } from "./lock";
import { carryOverrides } from "./route-overrides";
import { applied, install, KEY } from "./workflows.fixture";

// What the project changed on the routes of an extension, through an update of it.

const ROLE = { role: "admin" };
const LIMIT = { requests: 3, seconds: 60 };
const at = (...keys: string[]) =>
  keys.map((key) => ({ method: key.split(" ")[0]!, path: key.split(" ")[1]! }));

const file = (path: string) => ({
  "src/one.route.ts": `import { route } from "@neithly-com/sdk";\nexport default route.get("${path}", { access: "public" }, () => 1);\n`,
});

describe("what the project changed on a route", () => {
  it("follows it whole when only its parameters are renamed", () => {
    const own = { path: "/bought/:id/:line", access: ROLE, rateLimit: LIMIT };
    const { overrides, dropped, warnings } = carryOverrides(
      { "GET /orders/:id/:line": own },
      at("GET /orders/:orderId/:id", "GET /orders"),
    );
    // Each parameter by its place: the handler reads the new names.
    expect(overrides).toEqual({
      "GET /orders/:orderId/:id": { ...own, path: "/bought/:orderId/:id" },
    });
    expect(dropped).toEqual([]);
    expect(warnings).toEqual([
      "GET /orders/:id/:line is now GET /orders/:orderId/:id: what the project changed on it is kept",
    ]);
  });

  const lost: [string, Record<string, LockedOverride>, string[]][] = [
    ["another method", { "GET /orders/:id": { access: ROLE } }, ["POST /orders/:id"]],
    ["another path", { "GET /orders/:id": { access: ROLE } }, ["GET /purchases/:id"]],
    ["one more parameter", { "GET /orders/:id": { access: ROLE } }, ["GET /orders/:id/:line"]],
    ["no route at all", { "GET /orders/:id": { access: ROLE } }, []],
    [
      "two routes it could be",
      { "GET /orders/:id": { access: ROLE } },
      ["GET /orders/:orderId", "GET /Orders/:key"],
    ],
  ];
  it.each(lost)("goes with it, and is said, for %s", (_, before, routes) => {
    const { overrides, dropped } = carryOverrides(before, at(...routes));
    expect(overrides).toEqual({});
    expect(dropped).toEqual([{ route: "GET /orders/:id", access: ROLE }]);
  });

  it("is not given to a route that has its own, nor by two routes to one", () => {
    const own: Record<string, LockedOverride> = {
      "GET /orders/:id": { access: ROLE },
      "GET /orders/:key": { access: "user" },
    };
    expect(carryOverrides(own, at("GET /orders/:key"))).toMatchObject({
      overrides: { "GET /orders/:key": { access: "user" } },
      dropped: [{ route: "GET /orders/:id" }],
    });
    expect(carryOverrides(own, at("GET /orders/:orderId"))).toMatchObject({
      overrides: {},
      dropped: [{ route: "GET /orders/:id" }, { route: "GET /orders/:key" }],
    });
  });

  it("asks nothing for a path alone, and says a limit that was taken away", () => {
    const { dropped, warnings } = carryOverrides(
      { "GET /a": { path: "/b" }, "GET /c": { rateLimit: null } },
      [],
    );
    expect(dropped).toEqual([{ route: "GET /c", rateLimit: null }]);
    expect(warnings).toEqual([
      "GET /a is gone from this version: its override goes too",
      "GET /c is gone from this version: its override goes too",
    ]);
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
    const { after, droppedRoutes } = install(file("/orders/:orderId"), project, { extension });
    const kept = { path: "/bought/:orderId", access: ROLE, rateLimit: LIMIT };
    expect(readLock(after[LOCK_FILE]).extensions[KEY]?.overrides).toEqual({
      "GET /orders/:orderId": kept,
    });
    expect(after["apps/api/src/extensions.ts"]).toContain(JSON.stringify(kept));
    expect(droppedRoutes).toEqual([]);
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

  it("gives the routes that go, with their access and their limit", () => {
    const files = file("/purchases/:id");
    const { droppedRoutes, lock } = install(files, project, { extension });
    expect(lock.extensions[KEY]?.overrides).toEqual({});
    const expected = [
      { key: KEY, routes: [{ route: "GET /orders/:id", access: ROLE, rateLimit: LIMIT }] },
    ];
    expect(droppedRoutes).toEqual(expected);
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

  /** What an update asks to accept, from a version whose routes are these. */
  const asked = (files: Record<string, string>, optional: string[], from = before.after) =>
    install(files, from, { extension: extension(optional) }).droppedRoutes;
  const toAccept = (...turnedOff: string[]) => [
    { key: KEY, routes: [{ route: "GET /orders/:id", turnedOff }] },
  ];

  it("ask to accept a route the version needs, or one that may be it at another path", () => {
    expect(asked(file("/orders/:id"), [])).toEqual(toAccept("GET /orders/:id"));
    expect(asked(file("/orders/:orderId"), [])).toEqual(toAccept("GET /orders/:orderId"));
    expect(asked(file("/purchases/:id"), [])).toEqual(toAccept("GET /purchases/:id"));
    const two = { "src/two.route.ts": file("/orders/:b")["src/one.route.ts"] };
    expect(asked({ ...file("/orders/:a"), ...two }, [])).toEqual(
      toAccept("GET /orders/:a", "GET /orders/:b"),
    );
  });

  it("ask nothing of a route that stays off, of one that is only gone, or once it was accepted", () => {
    expect(asked(file("/orders/:orderId"), ["route:GET /orders/:orderId"])).toEqual([]);
    expect(asked({}, [])).toEqual([]);
    const { after } = install(file("/orders/:id"), before.after, { extension: extension([]) });
    expect(asked(file("/orders/:id"), [], after)).toEqual([]);
  });

  it("ask nothing of a route the person turns on again", () => {
    const again = { extension: extension(["route:GET /orders/:id"], "1.0.0"), off: [] };
    expect(install(file("/orders/:id"), before.after, again).droppedRoutes).toEqual([]);
  });

  it("leave alone a route that answered already, whatever its parameter is called", () => {
    const own = file("/orders/:id");
    const files = { ...own, "src/two.route.ts": file("/orders/:key")["src/one.route.ts"] };
    const optional = ["route:GET /orders/:id", "route:GET /orders/:key"];
    const both = install(files, undefined, {
      extension: extension(optional, "1.0.0"),
      off: ["route:GET /orders/:id"],
    }).after;
    const next = install(file("/orders/:key"), both, { extension: extension(optional) });
    const { off, routes } = next.lock.extensions[KEY] ?? {};
    expect(off).toEqual(["route:GET /orders/:id"]);
    expect(routes).toMatchObject([{ path: "/orders/:key" }]);
    expect(next.droppedRoutes).toEqual([]);
  });

  it("stay in the lock while the route is absent, and are found again when it is back", () => {
    const optional = ["route:GET /orders/:id"];
    const without = install({}, before.after, { extension: extension([]) });
    expect(without.lock.extensions[KEY]?.off).toEqual(optional);
    const back = install(file("/orders/:id"), without.after, { extension: extension(optional) });
    expect(back.lock.extensions[KEY]?.off).toEqual(optional);
    expect(asked(file("/orders/:id"), [], without.after)).toEqual(toAccept("GET /orders/:id"));
  });

  it("ask nothing when the route is gone and another only renames its parameter", () => {
    const other = (path: string) => ({ "src/two.route.ts": file(path)["src/one.route.ts"] });
    const optional = ["route:GET /orders/:id"];
    const both = install({ ...file("/orders/:id"), ...other("/bills/:id") }, undefined, {
      extension: extension(optional, "1.0.0"),
      off: optional,
    }).after;
    expect(asked(other("/bills/:key"), [], both)).toEqual([]);
  });
});
