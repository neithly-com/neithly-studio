import { describe, expect, it } from "vitest";

import { picker, typedTable } from "./index";

describe("a table read by its type", () => {
  it("writes the read-only part with the needs it shows", () => {
    expect(typedTable("Groups", "groups", ["name", "parent"])).toMatchObject({
      type: "typed-table",
      tableType: "groups",
      label: "Groups",
      needs: ["name", "parent"],
    });
  });

  it("writes a picker over the rows of a type", () => {
    expect(picker("group", "Group", { tool: "type", type: "groups" })).toMatchObject({
      type: "picker",
      rows: { tool: "type", type: "groups" },
    });
  });
});
