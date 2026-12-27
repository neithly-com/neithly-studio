import { describe, expect, it } from "vitest";

import { elementIndexSchema } from "./element-index";

const answer = {
  branch: "main",
  head: "a".repeat(40),
  elements: [],
  problems: [],
  truncated: false,
};

describe("the element index the API relays", () => {
  it("reads where the code asks for a named permission, one use for each place", () => {
    const use = {
      name: "orders.cancel",
      kind: "route",
      path: "apps/api/src/o.controller.ts",
      line: 7,
    };
    expect(elementIndexSchema.parse({ ...answer, permissionUses: [use] }).permissionUses).toEqual([
      use,
    ]);
  });

  it("takes the answer of a tool older than the field as having no uses", () => {
    expect(elementIndexSchema.parse(answer).permissionUses).toEqual([]);
  });

  it("refuses a use of a kind the console does not draw", () => {
    const use = { name: "x", kind: "cron", path: "a.ts", line: 1 };
    expect(elementIndexSchema.safeParse({ ...answer, permissionUses: [use] }).success).toBe(false);
  });
});
