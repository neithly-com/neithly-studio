import type { DbCondition, DbConditionGroup } from "@repo/element-index";
import { describe, expect, it } from "vitest";

import { type Level, moved } from "#src/components/organigram/where-layout";

const c = (column: string): DbCondition => ({ column, operator: "eq" });
const group = (connective: "and" | "or", ...conditions: (DbCondition | DbConditionGroup)[]) => ({
  connective,
  conditions,
});

describe("where layouts: where a dragged item may go", () => {
  // a and (b or c or (d and e)), g1 being the group at [1] and g2 the one at [1, 2].
  const root: Level = group(
    "and",
    c("a"),
    group("or", c("b"), c("c"), group("and", c("d"), c("e"))),
  );

  it("moves a condition into a group, as written, with its place counted before the move", () => {
    expect(moved(root, [0], [1], 1)).toEqual({
      connective: "and",
      items: [
        {
          connective: "or",
          items: [{ from: [1, 0] }, { from: [0] }, { from: [1, 1] }, expect.anything()],
        },
      ],
    });
    // Within a level, an item before the target shifts it up by one.
    expect(moved(root, [1, 0], [1], 3)).toMatchObject({
      items: [
        { from: [0] },
        { items: [{ from: [1, 1] }, { items: expect.anything() }, { from: [1, 0] }] },
      ],
    });
  });

  it("offers no drop that changes nothing", () => {
    expect(moved(root, [0], [], 0)).toBeUndefined();
    expect(moved(root, [0], [], 1)).toBeUndefined();
  });

  it("refuses a group dropped into itself or inside itself", () => {
    expect(moved(root, [1], [1], 0)).toBeUndefined();
    expect(moved(root, [1], [1, 2], 0)).toBeUndefined();
    expect(moved(root, [1, 2], [1, 2], 1)).toBeUndefined();
  });

  it("refuses a group that would go deeper than three levels, and allows one that fits", () => {
    // g1 holds g2: two levels. Into g2's level it would sit at the fourth.
    expect(moved(root, [1], [1, 2], 0)).toBeUndefined();
    const deep: Level = group(
      "and",
      c("a"),
      group("or", group("and", group("or", c("x")))),
      group("and", c("y")),
    );
    // The group at [2] (one level) into the innermost (depth 3): a fourth level.
    expect(moved(deep, [2], [1, 0, 0], 0)).toBeUndefined();
    // Into the group at depth 2 it is the third: fine.
    expect(moved(deep, [2], [1, 0], 0)).toBeDefined();
    // A condition has no depth.
    expect(moved(deep, [0], [1, 0, 0], 0)).toBeDefined();
  });

  it("moves a group out of its parent, its own conditions with it", () => {
    expect(moved(root, [1, 2], [], 0)).toEqual({
      connective: "and",
      items: [
        { connective: "and", items: [{ from: [1, 2, 0] }, { from: [1, 2, 1] }] },
        { from: [0] },
        { connective: "or", items: [{ from: [1, 0] }, { from: [1, 1] }] },
      ],
    });
  });
});
