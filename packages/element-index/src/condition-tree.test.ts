import { describe, expect, it } from "vitest";

import {
  conditionDepth,
  conditionTree,
  MAX_CONDITION_DEPTH,
  moveCondition,
  writeCondition,
} from "./condition-tree";
import { valueOfCode } from "./values";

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
    for (const code of [
      "items.includes(x)",
      "!items.includes(x)",
      "!!paid",
      "a?.b",
      "a[0]",
      "a + b",
      "a === 1 &&",
      "a ?? b",
      "false",
    ]) {
      expect(conditionTree(code)).toBeUndefined();
    }
  });

  it("reads a name alone as true, and a name after ! as false, as the If of the feedback", () => {
    expect(conditionTree("!jardinier.actif")).toEqual({
      connective: "and",
      items: [{ left: "jardinier.actif", operator: "falsy" }],
    });
    expect(conditionTree("paid && order.total > 0")).toEqual({
      connective: "and",
      items: [
        { left: "paid", operator: "truthy" },
        { left: "order.total", operator: ">", right: "0" },
      ],
    });
  });

  it("reads true, the condition of a new If, as no condition, and writes no condition as true", () => {
    expect(conditionTree("true")).toEqual({ connective: "and", items: [] });
    expect(writeCondition({ connective: "or", items: [] })).toBe("true");
  });

  it("writes back what it read", () => {
    for (const code of [
      "order.total >= 100",
      'a === 1 && b !== "x" && (c < 2 || d > 3)',
      "a === 1 || b === 2",
      "!jardinier.actif",
      "paid || (order.total > 0 && !order.cancelled)",
      "true",
    ]) {
      expect(writeCondition(conditionTree(code)!)).toBe(code);
    }
  });

  // A side typed as an expression bound with the comparison around it: « is false » on
  // `a === b` wrote `!a === b` (review of PR 871).
  it("writes in parentheses a side that holds an operator of its own", () => {
    expect(
      writeCondition({ connective: "and", items: [{ left: "a === b", operator: "falsy" }] }),
    ).toBe("!(a === b)");
    expect(
      writeCondition({
        connective: "and",
        items: [{ left: "a || b", operator: "===", right: "1" }],
      }),
    ).toBe("(a || b) === 1");
    expect(
      writeCondition({
        connective: "and",
        items: [{ left: "order.total", operator: ">", right: "limit * 2" }],
      }),
    ).toBe("order.total > (limit * 2)");
    expect(
      writeCondition({
        connective: "and",
        items: [{ left: "a ?? b", operator: "truthy" }],
      }),
    ).toBe("(a ?? b)");
    // What needs none is written as it is: names, calls, strings, negative numbers, `?.`.
    for (const side of [
      'count(items, "a + b")',
      "-1",
      "order?.total",
      "items[i + 1]",
      '"x || y"',
    ]) {
      expect(
        writeCondition({ connective: "and", items: [{ left: side, operator: "===", right: "0" }] }),
      ).toBe(`${side} === 0`);
    }
  });

  it("writes back a side it read in parentheses, without more of them", () => {
    for (const code of ["(a || b) === 1", "c > 0 && x > (limit * 2)"]) {
      expect(writeCondition(conditionTree(code)!)).toBe(code);
    }
  });

  it("reads == as ===, as the writer writes it", () => {
    expect(writeCondition(conditionTree("a == 1")!)).toBe("a === 1");
  });
});

describe("moving a condition in its tree (#517)", () => {
  const moved = (code: string, from: number[], to: number[]) => {
    const next = moveCondition(conditionTree(code)!, from, to);
    return next && writeCondition(next);
  };

  it("moves an item within its group, the target read as it was before the move", () => {
    expect(moved("a === 1 && b === 2 && c === 3", [0], [3])).toBe("b === 2 && c === 3 && a === 1");
    expect(moved("a === 1 && b === 2 && c === 3", [2], [0])).toBe("c === 3 && a === 1 && b === 2");
  });

  it("moves an item into another group, and a group with its items", () => {
    expect(moved("a === 1 && (b === 2 || c === 3)", [0], [1, 2])).toBe(
      "(b === 2 || c === 3 || a === 1)",
    );
    expect(moved("a === 1 && d === 4 && (b === 2 || c === 3)", [2], [0])).toBe(
      "(b === 2 || c === 3) && a === 1 && d === 4",
    );
  });

  it("refuses a group into itself, and a tree deeper than the form draws", () => {
    expect(moved("(a === 1 || b === 2) && c === 3", [0], [0, 1])).toBeUndefined();
    expect(MAX_CONDITION_DEPTH).toBe(4);
    const deep = conditionTree("a === 1 && (b === 2 || (c === 3 && (d === 4 || e === 5)))")!;
    expect(conditionDepth(deep)).toBe(4);
    expect(
      moveCondition(conditionTree("x === 1 && (b === 2 || (c === 3 && d === 4))")!, [0], [1, 1, 0]),
    ).toBeDefined();
    // A group put in the innermost one would be a fourth below the root: refused.
    expect(
      moveCondition(
        conditionTree("(x === 1 && y === 2) || (a === 1 && (b === 2 || (c === 3 && d === 4)))")!,
        [0],
        [1, 1, 1, 0],
      ),
    ).toBeUndefined();
  });
});

describe("a side of a condition, read as a value (#518)", () => {
  it("is a reference, a fixed value or an expression, as in the code", () => {
    expect(valueOfCode("input.order_id")).toEqual({ kind: "reference", code: "input.order_id" });
    expect(valueOfCode('"A-12"')).toEqual({ kind: "fixed", code: '"A-12"', fixed: "A-12" });
    expect(valueOfCode("null")).toEqual({ kind: "fixed", code: "null", fixed: null });
    expect(valueOfCode("total * 2")).toEqual({ kind: "expression", code: "total * 2" });
    expect(valueOfCode("a +")).toEqual({ kind: "expression", code: "a +" });
  });
});
