import { describe, expect, it } from "vitest";

import { listedOf } from "./listed";

describe("listedOf", () => {
  it("names the blocks of a plan by their file, with their category, without reading any code", () => {
    const listed = listedOf([
      { op: "node", file: "src/nodes/hash-password.node.ts", category: "security" },
      { op: "route", method: "POST", path: "/login", file: "src/login.route.ts" },
    ]);
    expect(listed.blocks).toEqual([{ name: "hash-password", category: "security" }]);
    expect(listed.routes).toEqual([{ method: "POST", path: "/login" }]);
  });

  it("lists nothing for a plan with no such operation", () => {
    expect(listedOf([])).toEqual({
      routes: [],
      blocks: [],
      env: [],
      providers: [],
      dependencies: [],
    });
  });
});
