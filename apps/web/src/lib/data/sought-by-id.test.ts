import { describe, expect, it } from "vitest";

import { soughtById } from "./sought-by-id";

const id = { column: "id", operator: "eq" as const };

describe("a row sought by its id", () => {
  it("is one whose only condition is its id", () => {
    expect(soughtById({ where: { connective: "and", conditions: [id] } })).toBe(true);
  });

  it.each([
    ["no condition", undefined],
    ["a condition written as code", { code: "sql`id = 1`" }],
    ["another column", { connective: "and" as const, conditions: [{ ...id, column: "email" }] }],
    [
      "another operator",
      { connective: "and" as const, conditions: [{ ...id, operator: "ne" as const }] },
    ],
    [
      "a second condition",
      { connective: "and" as const, conditions: [id, { ...id, column: "stock" }] },
    ],
    [
      "a group",
      { connective: "and" as const, conditions: [{ connective: "or" as const, conditions: [id] }] },
    ],
  ])("is not one with %s", (_name, where) => {
    expect(soughtById({ where })).toBe(false);
  });
});
