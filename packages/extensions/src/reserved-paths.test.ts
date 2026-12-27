import { describe, expect, it } from "vitest";

import { planOverrides } from "./apply";
import { buildPlans } from "./build";
import { checkExtension } from "./check";
import { manifestOf } from "./manifest";
import { messageText } from "./messages";
import { isReserved } from "./route-address";
import { applied, install, KEY } from "./workflows.fixture";

// The paths a project answers itself: no route of an extension goes there.

const file = (path: string) => ({
  "src/one.route.ts": `import { route } from "@neithly-com/sdk";\nexport default route.get("${path}", { access: "public" }, () => 1);\n`,
});
const reserved = (route: string) => messageText({ code: "reservedPath", key: KEY, route });

describe("the reserved paths", () => {
  it.each([
    "/health",
    "/Health/",
    "/health/live",
    "/swagger",
    "/swagger-json",
    "/docs/intro",
    "/docs-yaml",
    "/admin/v1",
    "/ADMIN/v1/runs/:id",
    "/admin/v2/x",
    "//health",
    "/health{/:part}",
  ])("have %s", (path) => {
    expect(isReserved(path)).toBe(true);
  });

  it.each([
    "/",
    "/healthy",
    "/orders/health",
    "/docs-of-orders",
    "/admin",
    "/admin/orders",
    "/:id",
  ])("leave %s free", (path) => {
    expect(isReserved(path)).toBe(false);
  });
});

describe("a route on a reserved path", () => {
  it("is refused by the check of its author", () => {
    const definition = { id: "acme/stripe", targets: ["nestjs"], settings: {} };
    const files: Record<string, string> = file("/health");
    const { plans } = buildPlans(definition, files);
    for (const { key, plan } of plans) files[`plans/${key}.json`] = JSON.stringify(plan);
    const manifest = { ...manifestOf(definition, files, plans), version: "1.0.0" };
    expect(checkExtension({ manifest, definition, files, images: {} })).toContain(
      `plans/${plans[0]?.key}.json: the route GET /health is on a reserved path, which a project answers itself: give it another one`,
    );
  });

  it("is refused at the add, unless a base address takes it elsewhere", () => {
    expect(install(file("/health")).problems).toEqual([reserved("GET /health")]);
    expect(install(file("/health"), undefined, { baseAddress: "/stripe" }).problems).toEqual([]);
  });

  it("is refused when the base address puts it there", () => {
    expect(install(file("/v1/runs"), undefined, { baseAddress: "/admin" }).problems).toEqual([
      reserved("GET /admin/v1/runs"),
    ]);
  });

  const project = install(file("/orders")).after;

  it("is refused at an update, and one the project moved elsewhere is not", () => {
    expect(install(file("/docs"), project).problems).toEqual([reserved("GET /docs")]);
    const moved = applied(
      install(file("/docs"), undefined, { baseAddress: "/stripe" }).after,
      planOverrides({
        slug: KEY,
        overrides: { "GET /docs": { path: "/guide" } },
        projectFile: (path) =>
          install(file("/docs"), undefined, { baseAddress: "/stripe" }).after[path],
        sdkFiles: [{ path: "src/index.ts", content: "export {};\n" }],
      }).changes,
    );
    expect(install(file("/docs"), moved, { baseAddress: "" }).problems).toEqual([]);
  });

  it("is refused when the project gives it that path, and nothing is written", () => {
    const { problems, changes } = planOverrides({
      slug: KEY,
      overrides: { "GET /orders": { path: "/swagger-json" } },
      projectFile: (path) => project[path],
      sdkFiles: [{ path: "src/index.ts", content: "export {};\n" }],
    });
    expect(problems).toEqual([reserved("GET /swagger-json")]);
    expect(changes).toEqual([]);
  });
});
