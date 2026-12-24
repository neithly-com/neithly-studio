import { describe, expect, it } from "vitest";

import {
  dependenciesOf,
  importersOf,
  manifestsOf,
  targetOf,
  versionOf,
} from "#src/components/packages/manifests";

describe("the manifests of a monorepo (docs/test-plan: npm packages)", () => {
  it("keeps the root, the applications and the shared packages, the root first", () => {
    expect(
      manifestsOf([
        "apps/bot/package.json",
        "apps/bot/src/package.json",
        "node_modules/x/package.json",
        "package.json",
        "packages/utils/package.json",
        "tooling/x/package.json",
        "apps/api/package.json",
      ]),
    ).toEqual([
      "package.json",
      "apps/api/package.json",
      "apps/bot/package.json",
      "packages/utils/package.json",
    ]);
  });

  it("tells the folder a manifest is in", () => {
    expect(targetOf("package.json")).toBe(".");
    expect(targetOf("apps/bot/package.json")).toBe("apps/bot");
  });

  it("reads the dependencies, development ones marked, and nothing from a broken manifest", () => {
    const text = JSON.stringify({
      dependencies: { necord: "^7.1.2", "@repo/x": "workspace:*" },
      devDependencies: { prettier: "3.8.0" },
      scripts: { a: "b" },
    });
    expect(dependenciesOf(text)).toEqual([
      { name: "@repo/x", range: "workspace:*", dev: false },
      { name: "necord", range: "^7.1.2", dev: false },
      { name: "prettier", range: "3.8.0", dev: true },
    ]);
    expect(dependenciesOf("{ not json")).toEqual([]);
    expect(dependenciesOf('{"dependencies": {"a": 1}}')).toEqual([]);
  });

  it("shows the version under a range", () => {
    expect(versionOf("^7.1.2")).toBe("7.1.2");
    expect(versionOf("~1.0.0")).toBe("1.0.0");
    expect(versionOf("workspace:*")).toBe("workspace:*");
  });

  it("finds the files that import a package, not those that only mention it", () => {
    const at = (path: string, ...texts: string[]) => ({
      path,
      lines: texts.map((text, index) => ({ line: index + 1, text })),
    });
    const files = [
      at("apps/bot/src/a.ts", 'import { x } from "necord";'),
      at("apps/bot/src/b.ts", "const n = require('necord/sub');"),
      at("apps/bot/src/c.ts", "// we used necord before", 'const s = "necord";'),
      at("apps/bot/src/d.ts", 'const m = await import("necord");'),
      at("apps/bot/src/e.ts", 'import x from "necord-extra";'),
      at("apps/api/src/f.ts", 'import { x } from "necord";'),
      at("apps/bot/package.json", '"necord": "^7"'),
    ];
    expect(importersOf(files, "necord", "apps/bot").map((hit) => hit.path)).toEqual([
      "apps/bot/src/a.ts",
      "apps/bot/src/b.ts",
      "apps/bot/src/d.ts",
    ]);
    expect(importersOf(files, "necord", ".")).toHaveLength(4);
    expect(
      importersOf([at("apps/bot/src/g.ts", 'import x from "@a/b.c";')], "@a/b.c", "."),
    ).toHaveLength(1);
  });
});
