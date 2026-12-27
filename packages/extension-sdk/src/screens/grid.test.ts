import { describe, expect, it } from "vitest";

import {
  boolean,
  data,
  generated,
  grid,
  heatmap,
  list,
  rowOf,
  selectFrom,
  shape,
  string,
  textInput,
} from "./index";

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

  it("says it on a heat map too, which the Overview draws", () => {
    const named = data("named", { roles: list(shape({ id: string(), name: string() })) });
    const built = heatmap(named.roles, [], {
      scale: [{ max: 100, tone: "info", label: "Any" }],
      rowSubtitle: [{ path: "table" }],
    });
    expect(built).toMatchObject({ rows: { subtitle: [{ path: "table" }] }, heat: {} });
  });
});

describe("grid rows that the table changes itself", () => {
  const named = data("named", {
    permissions: list(
      shape({ id: string(), name: string(), table: string(), description: string() }),
    ),
  });
  const row = rowOf(named.permissions, []);

  it("says the fields of the row, the add, the pencil and the trash", () => {
    const built = grid(
      named.permissions,
      {
        rowEditing: {
          fields: [
            selectFrom("Table", row.table, { tool: "tables" }),
            textInput("What it allows", row.description),
          ],
          add: { label: "Add a permission", default: { id: generated(), name: "" } },
          editable: true,
          removable: true,
        },
      },
      [],
    );
    expect(built).toMatchObject({
      rows: {
        fields: [
          { type: "field", path: "table", control: "select", from: { tool: "tables" } },
          { type: "field", path: "description", control: "text" },
        ],
        add: { label: "Add a permission", default: { id: { $generate: "id" }, name: "" } },
        editable: true,
        removable: true,
      },
    });
  });

  it("leaves the rows as they were without it", () => {
    const built = grid(named.permissions, {}, []);
    expect(built).toMatchObject({ rows: { path: "permissions" } });
    expect(JSON.stringify(built)).not.toMatch(/editable|removable|"fields"/);
  });
});
