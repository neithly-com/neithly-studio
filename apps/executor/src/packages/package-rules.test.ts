import { describe, expect, it } from "vitest";

import { InvalidRequest } from "#src/names";
import {
  fixedVersion,
  flagsOf,
  packageName,
  packageVersion,
  resemblesPopular,
} from "#src/packages/package-rules";

const NOW = new Date("2026-12-24T00:00:00Z");
const POPULAR = ["react", "lodash", "express", "discord.js"];
const facts = (extra = {}) => ({
  name: "necord",
  license: "MIT",
  deprecated: null,
  publishedAt: new Date("2026-01-01T00:00:00Z"),
  weeklyDownloads: 6500,
  ...extra,
});

describe("packageName (docs/test-plan: npm packages, invalid input and security)", () => {
  it.each(["necord", "date-fns", "discord.js", "@necord/pagination", "a"])("accepts %s", (name) => {
    expect(packageName(name)).toBe(name);
  });

  it.each([
    "git+https://github.com/a/b.git",
    "github:a/b",
    "a/b",
    "file:../x",
    "link:../x",
    "workspace:*",
    "https://example.com/x.tgz",
    "npm:other@1",
    "../x",
    "./x",
    "~/x",
  ])("refuses the source %s", (name) => {
    expect(() => packageName(name)).toThrow(InvalidRequest);
  });

  it.each([
    "",
    "Upper",
    "a b",
    "-a",
    ".a",
    "_a",
    "a;rm -rf /",
    "$(id)",
    "@scope",
    "@/a",
    "@a/b/c",
    "a..b",
    "node_modules",
    `a${"b".repeat(215)}`,
  ])("refuses the name %j", (name) => {
    expect(() => packageName(name)).toThrow(InvalidRequest);
  });
});

describe("packageVersion", () => {
  it("defaults to latest and keeps an exact version or a tag", () => {
    expect(packageVersion(undefined)).toBe("latest");
    expect(packageVersion("1.2.3")).toBe("1.2.3");
    expect(packageVersion("2.0.0-beta.1")).toBe("2.0.0-beta.1");
    expect(packageVersion("next")).toBe("next");
  });

  it.each([
    "^1.2.3",
    "~1",
    "*",
    "1.x",
    ">=1",
    "git+https://x",
    "file:x",
    "1.2.3; ls",
    "http://x/y.tgz",
  ])("refuses %s", (version) => {
    expect(() => packageVersion(version)).toThrow(InvalidRequest);
  });
});

describe("flagsOf", () => {
  it("flags nothing on a well known permissive package", () => {
    expect(flagsOf(facts(), NOW, POPULAR)).toEqual([]);
  });

  it("flags a strong copyleft licence and a missing one", () => {
    expect(flagsOf(facts({ license: "AGPL-3.0-only" }), NOW, POPULAR)).toEqual(["copyleft"]);
    expect(flagsOf(facts({ license: null }), NOW, POPULAR)).toEqual(["no_license"]);
    expect(flagsOf(facts({ license: "LGPL-3.0" }), NOW, POPULAR)).toEqual([]);
  });

  it("flags a deprecated, a recent and a little used package", () => {
    expect(
      flagsOf(
        facts({
          deprecated: "use other",
          publishedAt: new Date("2026-12-20T00:00:00Z"),
          weeklyDownloads: 12,
        }),
        NOW,
        POPULAR,
      ),
    ).toEqual(["deprecated", "recent", "few_downloads"]);
  });

  it("flags a name one edit away from a popular package, not the package itself", () => {
    expect(resemblesPopular("reacts", POPULAR)).toBe(true);
    expect(resemblesPopular("lodahs", POPULAR)).toBe(false);
    expect(resemblesPopular("discordjs", POPULAR)).toBe(true);
    expect(resemblesPopular("react", POPULAR)).toBe(false);
    expect(resemblesPopular("necord", POPULAR)).toBe(false);
    expect(flagsOf(facts({ name: "expresss" }), NOW, POPULAR)).toEqual(["similar_name"]);
  });
});

describe("the fixed version offered with a critical flaw", () => {
  const all = ["14.27.0", "14.28.0", "14.28.1", "14.29.0", "15.0.0-rc.1", "15.0.0", "14.9.0"];

  it("is the nearest later stable version that is safe", async () => {
    const safe = async (version: string) => !["14.28.0"].includes(version);
    expect(await fixedVersion("14.27.0", all, safe)).toBe("14.28.1");
  });

  it("skips the earlier and the pre-release versions, and gives null when none is safe or told", async () => {
    const asked: string[] = [];
    await fixedVersion("14.27.0", all, async (version) => (asked.push(version), false));
    expect(asked).not.toContain("14.9.0");
    expect(asked).not.toContain("15.0.0-rc.1");
    expect(await fixedVersion("14.27.0", all, async () => false)).toBeNull();
    expect(await fixedVersion("14.27.0", all, async () => undefined)).toBeNull();
  });
});
