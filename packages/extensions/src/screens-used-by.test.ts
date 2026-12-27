import { describe, expect, it } from "vitest";

import { readScreens, screenProblems } from "./screens";

const valid = {
  ui: 1,
  id: "permissions",
  title: "Permissions",
  at: "ui.project-page@1",
  body: [{ type: "heading", text: "Rights" }],
};

describe("the « Used by » column of a table", () => {
  const table = (usedBy: unknown) => ({
    type: "table",
    rows: { document: "p.json", path: "permissions", key: "name", title: "name" },
    usedBy,
    columns: [
      {
        type: "column",
        key: "a",
        cells: [
          {
            type: "field",
            document: "p.json",
            path: "r.{row}.{column}",
            label: { key: "f" },
            control: "choice",
            options: [{ value: "x", label: { key: "x" } }],
          },
        ],
      },
    ],
  });
  const filesOf = (usedBy: unknown) => ({
    "a.screen.json": JSON.stringify({ ...valid, body: [table(usedBy)] }),
    "locales/en.json": "{}",
  });

  it("reads the column, and asks for the text of its title like any other", () => {
    const files = filesOf({ title: { key: "used" }, tool: "permissions" });
    expect(readScreens(files).problems).toEqual([]);
    expect(screenProblems(files).join("\n")).toContain('"used"');
  });

  it("refuses a source of uses the tool does not read, and a column with no title", () => {
    for (const usedBy of [{ title: { key: "used" }, tool: "tables" }, { tool: "permissions" }]) {
      expect(readScreens(filesOf(usedBy)).problems.length).toBeGreaterThan(0);
    }
  });
});
