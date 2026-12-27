import { describe, expect, it } from "vitest";

import { boolean, data, grid, list, shape, string } from "./index";

describe("grid rows from a list", () => {
  it("says a subtitle under the title of each row", () => {
    const named = data("named", {
      permissions: list(shape({ id: string(), name: string(), table: string(), open: boolean() })),
    });
    const built = grid(
      named.permissions,
      { rowSubtitle: [{ path: "table", text: "table {value}" }, { path: "description" }] },
      [],
    );
    expect(built).toMatchObject({
      rows: {
        path: "permissions",
        subtitle: [{ path: "table", text: "table {value}" }, { path: "description" }],
      },
    });
  });

  it("leaves the rows of the tables of the project without one", () => {
    expect(grid({ tool: "tables", extensionTables: false }, {}, [])).toMatchObject({
      rows: { tool: "tables" },
    });
  });
});
