import { describe, expect, it } from "vitest";

import { devBuildArgs } from "#src/dev/dev-build";

describe("devBuildArgs", () => {
  it("builds only the applications named", () => {
    const args = devBuildArgs(["api", "web"]);
    expect(args.slice(0, 3)).toEqual(["turbo", "run", "build"]);
    expect(args).toContain("--filter=api");
    expect(args).toContain("--filter=web");
  });

  // Ten builds at once (turbo's default) took all four cores and the memory of the host when a
  // project had thirty applications.
  it("limits how many builds run at once", () => {
    expect(devBuildArgs(["a", "b", "c"])).toContain("--concurrency=2");
  });
});
