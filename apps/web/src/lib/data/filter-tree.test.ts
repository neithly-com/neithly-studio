import { describe, expect, it } from "vitest";

import { type DataFilterNode, leavesOf, nodesOf, pruned, treeOf } from "#src/lib/data/filter-tree";

const status = { column: "status", op: "eq", value: "paid" } as const;
const qty = { column: "quantity", op: "gt", value: "3" } as const;
const note = { column: "note", op: "null" } as const;

describe("the filters of the rows as blocks", () => {
  it("shows a list as all of its items, and writes it back the same", () => {
    const list: DataFilterNode[] = [status, { any: [qty, { all: [note, status] }] }];

    const tree = treeOf(list);

    expect(tree).toEqual({
      connective: "and",
      items: [
        status,
        { connective: "or", items: [qty, { connective: "and", items: [note, status] }] },
      ],
    });
    expect(nodesOf(tree)).toEqual(list);
  });

  it("shows a list that is one any as its root joined by or, and writes it back", () => {
    const list: DataFilterNode[] = [{ any: [status, qty] }];

    expect(treeOf(list)).toEqual({ connective: "or", items: [status, qty] });
    expect(nodesOf(treeOf(list))).toEqual(list);
    // An empty root has nothing to say, whatever it is joined by.
    expect(nodesOf({ connective: "or", items: [] })).toEqual([]);
  });

  it("lists the filters of a list, groups opened", () => {
    expect(leavesOf([status, { any: [qty, { all: [note] }] }])).toEqual([status, qty, note]);
  });

  it("takes off the filters it refuses and the groups they leave empty", () => {
    const list: DataFilterNode[] = [status, { any: [qty, { all: [note] }] }];

    expect(pruned(list, (filter) => filter.column !== "note")).toEqual([status, { any: [qty] }]);
    expect(pruned(list, (filter) => filter.column === "status")).toEqual([status]);
  });
});
