import { describe, expect, it } from "vitest";

import {
  dependenciesOf,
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
});
