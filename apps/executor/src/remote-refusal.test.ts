import { describe, expect, it } from "vitest";

import { refusesWorkflows } from "#src/repository";

describe("a push the remote turns down", () => {
  it("knows GitHub's refusal of a token that may not write workflows", () => {
    const github =
      "refusing to allow a Personal Access Token to create or update workflow `.github/workflows/ci.yml` without `workflow` scope";
    expect(refusesWorkflows(github)).toBe(true);
    expect(refusesWorkflows("protected branch hook declined")).toBe(false);
  });
});
