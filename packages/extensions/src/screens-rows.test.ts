import { describe, expect, it } from "vitest";

import { languageStatus, readScreens } from "./screens";

const screen = (rows: object) => ({
  ui: 1,
  id: "named",
  title: { key: "title" },
  at: "ui.project-page@1",
  body: [
    {
      type: "table",
      rows: { document: "p.json", path: "items", key: "id", title: "name", ...rows },
      columns: [
        {
          type: "column",
          key: "c",
          cells: [{ type: "field", document: "p.json", path: "x", label: "X", control: "toggle" }],
        },
      ],
    },
  ],
});
const problems = (rows: object) =>
  readScreens({ "a.screen.json": JSON.stringify(screen(rows)) }).problems;

const field = (path: string, control = "text") => ({
  type: "field",
  document: "p.json",
  path,
  label: { key: `field.${path}` },
  control,
});

describe("the rows of a table that a table changes itself", () => {
  it("accepts fields, an add, a pencil and a trash", () => {
    expect(
      problems({
        fields: [field("table", "select"), field("description")],
        add: { label: { key: "add" }, default: { id: { $generate: "id" }, name: "" } },
        editable: true,
        removable: true,
      }),
    ).toEqual([]);
  });

  it("refuses more than four fields, or none", () => {
    const five = ["a", "b", "c", "d", "e"].map((path) => field(path));
    expect(problems({ fields: five }).length).toBeGreaterThan(0);
    expect(problems({ fields: [] }).length).toBeGreaterThan(0);
  });

  it("refuses an add with no label", () => {
    expect(problems({ add: { default: {} } }).length).toBeGreaterThan(0);
  });

  it("counts the texts of the fields and the add among the keys a screen uses", () => {
    const files = {
      "a.screen.json": JSON.stringify(
        screen({ fields: [field("table", "select")], add: { label: { key: "add" }, default: {} } }),
      ),
      "locales/en.json": JSON.stringify({ title: "Named" }),
      "locales/fr.json": JSON.stringify({ title: "Nommées" }),
    };
    expect(languageStatus(files)).toEqual([
      { code: "en", missing: ["add", "field.table"] },
      { code: "fr", missing: ["add", "field.table"] },
    ]);
  });
});
