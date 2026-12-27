import { describe, expect, it } from "vitest";

import { data, selectFrom, picker, string, typedTable } from "./index";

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

describe("a table read by its type from another extension", () => {
  const named = data("named", { table: string() });
  it("passes the extension to the read-only part, a picker and a select", () => {
    expect(typedTable("Groups", "groups", ["name"], "neithly-com--scope")).toMatchObject({
      extension: "neithly-com--scope",
    });
    expect(
      picker("group", "Group", { tool: "type", type: "groups", extension: "neithly-com--scope" }),
    ).toMatchObject({ rows: { extension: "neithly-com--scope" } });
    expect(
      selectFrom("Table", named.table, {
        tool: "tables",
        type: "groups",
        extension: "neithly-com--scope",
      }),
    ).toMatchObject({ from: { type: "groups", extension: "neithly-com--scope" } });
  });

  it("leaves it out when none is named", () => {
    expect(typedTable("Groups", "groups")).not.toHaveProperty("extension");
    expect(selectFrom("T", named.table, { tool: "tables", type: "groups" })).not.toHaveProperty(
      "from.extension",
    );
  });
});
