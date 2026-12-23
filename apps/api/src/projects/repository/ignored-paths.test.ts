import { describe, expect, it } from "vitest";

import { ignorePatternsOf, isIgnored } from "./ignored-paths";

describe("isIgnored", () => {
  it.each([
    ["apps/web/src/generated/api.ts", "generated", true],
    ["apps/web/src/generated/api.ts", "**/generated/**", true],
    ["apps/web/src/generated/api.ts", "apps/web/src/generated/", true],
    ["apps/web/src/api.gen.ts", "*.gen.ts", true],
    ["apps/web/src/api.gen.ts", "src/*.gen.ts", false],
    ["apps/web/src/api.gen.ts", "/apps/web/src/*.gen.ts", true],
    ["generated", "generated/", false],
    ["apps/web/src/api.ts", "*.gen.ts", false],
    [".vscode/settings.json", "**/*.json", true],
    [".prettierrc.json", "*.json", true],
    [".vscode/settings.json", ".vscode", true],
  ])("says whether %s is left out by %s", (path, pattern, ignored) => {
    expect(isIgnored(path, [pattern])).toBe(ignored);
  });

  it("keeps what a later pattern takes back", () => {
    expect(isIgnored("docs/a.md", ["docs/**", "!docs/a.md"])).toBe(false);
  });
});

describe("ignorePatternsOf", () => {
  it.each([undefined, "{", "null", '{ "ignorePatterns": "dist" }'])(
    "gives none for %s",
    (configText) => {
      expect(ignorePatternsOf(configText)).toEqual([]);
    },
  );

  it("gives those the settings list", () => {
    expect(ignorePatternsOf('{ "ignorePatterns": ["dist", 3] }')).toEqual(["dist"]);
  });
});
