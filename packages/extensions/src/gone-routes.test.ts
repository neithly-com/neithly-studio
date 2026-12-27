import { describe, expect, it } from "vitest";

import { LOCK_FILE, planOverrides, readLock } from "./apply";
import { type BuildDefinition, buildPlans } from "./build";
import { mentions } from "./changelog";
import { checkExtension } from "./check";
import { extensionSchema } from "./extension";
import { applied, install, KEY, PROJECT } from "./workflows.fixture";

// The routes a version, or other settings, take out of a project (#2193): who calls them gets a 404.

const route = (method: string, path: string) =>
  `import { route } from "@neithly-com/sdk";\nexport default route.${method}("${path}", { access: "public" }, () => 1);\n`;
const LIST = { "src/list.route.ts": route("get", "/orders") };
const ONE = { "src/one.route.ts": route("get", "/orders/:id") };

const EXTENSION = {
  manifest: 2,
  kind: "module",
  id: "acme/stripe",
  name: "Stripe",
  targets: ["nestjs"],
} as const;

const goneOf = (project: Record<string, string>, files: Record<string, string>) =>
  install(files, project, {
    baseFile: (path) => ({ ...LIST, ...ONE })[path],
    extension: extensionSchema.parse({ ...EXTENSION, version: "2.0.0" }),
  }).gone;

describe("the routes a new version no longer has", () => {
  const { after: project, problems } = install({ ...LIST, ...ONE });

  it("are named by their method and path", () => {
    expect(problems).toEqual([]);
    const moved = { ...ONE, "src/list.route.ts": route("get", "/purchases") };
    expect(goneOf(project, moved)).toEqual([
      { key: KEY, names: [{ kind: "route", name: "GET /orders", original: "GET /orders" }] },
    ]);
    const posted = { ...ONE, "src/list.route.ts": route("post", "/orders") };
    expect(goneOf(project, posted)[0]?.names).toMatchObject([{ name: "GET /orders" }]);
  });

  it("are not those that only change file, or the name of a parameter", () => {
    const same = {
      "src/all.route.ts": route("get", "/orders"),
      "src/one.route.ts": route("get", "/orders/:orderId"),
      "src/new.route.ts": route("post", "/orders"),
    };
    expect(goneOf(project, same)).toEqual([]);
  });

  it("are said where the project answers them: its base address, the path it gave", () => {
    const based = install({ ...LIST, ...ONE }, PROJECT, { baseAddress: "/shop" }).after;
    const own = applied(
      based,
      planOverrides({
        slug: KEY,
        overrides: { "GET /orders/:id": { path: "/bought/:id" } },
        projectFile: (path) => based[path],
        sdkFiles: [{ path: "src/index.ts", content: "export {};\n" }],
      }).changes,
    );
    expect(readLock(own[LOCK_FILE]).extensions[KEY]?.baseAddress).toBe("/shop");
    expect(goneOf(own, { "src/new.route.ts": route("get", "/new") })[0]?.names).toEqual([
      { kind: "route", name: "GET /shop/orders", original: "GET /orders" },
      { kind: "route", name: "GET /shop/bought/:id", original: "GET /orders/:id" },
    ]);
    // Its parameter has another name: the route keeps the path the project gave it.
    const renamed = { ...LIST, "src/one.route.ts": route("get", "/orders/:orderId") };
    expect(goneOf(own, renamed)).toEqual([]);
    expect(goneOf(own, { ...LIST, ...ONE })).toEqual([]);
  });

  it("are all of them when the update gives another base address", () => {
    const { gone } = install({ ...LIST, ...ONE }, project, {
      baseAddress: "/shop",
      extension: extensionSchema.parse({ ...EXTENSION, version: "2.0.0" }),
    });
    expect(gone[0]?.names.map(({ name }) => name)).toEqual(["GET /orders", "GET /orders/:id"]);
  });
});

describe("a note that names a route", () => {
  const cases: [string, string, boolean][] = [
    ["`GET /orders` is now `GET /purchases`.", "GET /orders", true],
    ["The route /orders is gone.", "GET /orders", true],
    ["/orders: now /purchases", "GET /orders", true],
    ["`POST /orders` is gone.", "GET /orders", false],
    ["`GET /orders/:id` is gone.", "GET /orders", false],
    ["`GET /shop/orders` is new.", "GET /orders", false],
    ["`/orders/` is gone.", "GET /orders", true],
    ["`/orders/late` is gone.", "GET /orders", false],
    ["`/orders/*rest` is gone.", "GET /orders", false],
    ["`/orders/{id}` is gone.", "GET /orders", false],
    ["Our orders are faster.", "GET /orders", false],
    ["`/orders/:id` is gone.", "GET /orders/:id", true],
    ["Faster and/or smaller.", "GET /", false],
    ["`GET /` is gone.", "GET /", true],
  ];
  it.each(cases)("%s names %s: %s", (note, original, expected) => {
    expect(mentions(note, { kind: "route", original }, "stripe")).toBe(expected);
  });
});

it("is asked of the changelog by the check, whatever the settings of the route", () => {
  const definition: BuildDefinition = { id: "acme/stripe", targets: ["nestjs"] };
  const withPlans = (files: Record<string, string>) => ({
    ...files,
    ...Object.fromEntries(
      buildPlans(definition, files).plans.map(({ key, plan }) => [
        `plans/${key}.json`,
        JSON.stringify(plan),
      ]),
    ),
  });
  const run = (changelog: string) =>
    checkExtension({
      manifest: { ...EXTENSION, version: "2.0.0" },
      definition,
      files: { ...withPlans(ONE), "CHANGELOG.md": changelog },
      images: {},
      previous: { version: "1.0.0", files: withPlans({ ...LIST, ...ONE }) },
    }).filter((problem) => problem.startsWith("CHANGELOG.md"));
  expect(run("## 2.0.0\n\n- Faster.\n")).toEqual([
    expect.stringContaining("the route GET /orders of 1.0.0 is gone"),
  ]);
  expect(run("## 2.0.0\n\n- `GET /orders` is removed.\n")).toEqual([]);
});
