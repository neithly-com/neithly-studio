import { describe, expect, it } from "vitest";

import { conditionTree, writeCondition } from "./condition-tree";

describe("a condition as a form says it (#518)", () => {
  it("reads one comparison as a group of one", () => {
    expect(conditionTree("order.total >= 100")).toEqual({
      connective: "and",
      items: [{ left: "order.total", operator: ">=", right: "100" }],
    });
  });

  it("reads a chain of and as one group, and a group in parentheses as a group in it", () => {
    expect(conditionTree('a === 1 && b !== "x" && (c < 2 || d > 3)')).toEqual({
      connective: "and",
      items: [
        { left: "a", operator: "===", right: "1" },
        { left: "b", operator: "!==", right: '"x"' },
        {
          connective: "or",
          items: [
            { left: "c", operator: "<", right: "2" },
            { left: "d", operator: ">", right: "3" },
          ],
        },
      ],
    });
  });

  it("leaves what a form cannot say to the code", () => {
    for (const code of ["!paid", "items.includes(x)", "paid", "a + b", "a === 1 &&", "a ?? b"]) {
      expect(conditionTree(code)).toBeUndefined();
    }
  });

  it("writes back what it read", () => {
    for (const code of [
      "order.total >= 100",
      'a === 1 && b !== "x" && (c < 2 || d > 3)',
      "a === 1 || b === 2",
    ]) {
      expect(writeCondition(conditionTree(code)!)).toBe(code);
    }
  });

  it("reads == as ===, as the writer writes it", () => {
    expect(writeCondition(conditionTree("a == 1")!)).toBe("a === 1");
  });
});
