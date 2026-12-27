import { describe, expect, it } from "vitest";

import { LOCK_FILE, planOverrides, readLock } from "./apply";
import { extensionSchema } from "./extension";
import { applied, install, KEY } from "./workflows.fixture";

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
