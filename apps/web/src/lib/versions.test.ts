import { expect, it } from "vitest";

import { compareVersions, jumpBetween, parseVersion } from "#src/lib/versions";

it("orders versions by number, a pre-release before its release", () => {
  const given = ["2.0.0", "1.10.0", "1.2.0", "2.0.0-beta.10", "2.0.0-beta.2", "1.2.3+build.1"];
  expect(given.toSorted(compareVersions)).toEqual([
    "1.2.0",
    "1.2.3+build.1",
    "1.10.0",
    "2.0.0-beta.2",
    "2.0.0-beta.10",
    "2.0.0",
  ]);
});

it("says how far a version is, and whether it is a pre-release", () => {
  expect(jumpBetween("2.0.0", "1.9.9")).toBe("major");
  expect(jumpBetween("1.3.0", "1.2.9")).toBe("minor");
  expect(jumpBetween("1.2.4", "1.2.3")).toBe("patch");
  expect(parseVersion("3.1.0-rc.1")).toMatchObject({ major: 3, prerelease: true });
  expect(parseVersion("3.1.0")).toMatchObject({ major: 3, prerelease: false });
});

it("keeps a text that is no version in the list, as the first of all", () => {
  expect(["1.0.0", "1.2", "0.1.0"].toSorted(compareVersions)).toEqual(["1.2", "0.1.0", "1.0.0"]);
  expect(parseVersion("1.2")).toEqual({ major: 0, minor: 0, patch: 0, prerelease: false });
});
