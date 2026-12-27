import { describe, expect, it } from "vitest";

import { LOCK_FILE, planInstallSet, planOverrides, readLock } from "./apply";
import { buildPlans } from "./build";
import { extensionSchema } from "./extension";
import { applied, install, KEY, PROJECT } from "./workflows.fixture";

// What the project changed on the routes of extensions, in the files an update writes.

const ROLE = { role: "admin" };
const LIMIT = { requests: 3, seconds: 60 };

const file = (path: string) => ({
  "src/one.route.ts": `import { route } from "@neithly-com/sdk";\nexport default route.get("${path}", { access: "public" }, () => 1);\n`,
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

describe("a route that goes from one extension to another in the same change", () => {
  const input = (id: string, version: string, files: Record<string, string>) => ({
    extension: extensionSchema.parse({
      manifest: 2,
      kind: "module",
      id,
      name: id,
      version,
      targets: ["nestjs"],
    }),
    plan: buildPlans({ id, targets: ["nestjs"] }, files).plans[0]!.plan,
    settings: {},
    apps: [{ folder: "api", kind: "nestjs" }],
    source: { repository: id, folder: "", commit: "c".repeat(40) },
    extensionFile: (path: string) => files[path],
    sdkFiles: [{ path: "src/index.ts", content: "export {};\n" }],
  });
  const first = applied(
    PROJECT,
    planInstallSet([
      { ...input("acme/shop", "1.0.0", file("/orders")), projectFile: (path) => PROJECT[path] },
    ]).changes,
  );
  const project = applied(
    first,
    planOverrides({
      slug: "acme--shop",
      overrides: { "GET /orders": { access: "key" } },
      projectFile: (path) => first[path],
      sdkFiles: [],
    }).changes,
  );
  const shop = input("acme/shop", "2.0.0", file("/shop"));
  const orders = input("acme/orders", "1.0.0", file("/orders/all"));

  it.each([
    ["before", [orders, shop]],
    ["after", [shop, orders]],
  ])("comes closed, written %s the one it leaves", (_, inputs) => {
    const { closedRoutes, lock, problems } = planInstallSet(
      inputs.map((each) => ({ ...each, projectFile: (path: string) => project[path] })),
      { openRoutes: { "acme--shop": { "GET /shop": "extension" } } },
    );
    expect(problems).toEqual([]);
    expect(lock.extensions["acme--orders"]?.overrides).toEqual({
      "GET /orders/all": { access: "closed" },
    });
    expect(closedRoutes).toContainEqual({
      key: "acme--orders",
      routes: [{ route: "GET /orders/all", from: "GET /orders", own: "public", access: "key" }],
    });
  });
});
