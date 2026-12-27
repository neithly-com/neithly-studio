import { describe, expect, it } from "vitest";

import { readScreens } from "./screens";

const read = (body: unknown[]) =>
  readScreens({
    "t.screen.json": JSON.stringify({
      ui: 1,
      id: "typed",
      title: "Typed",
      at: "ui.project-page@1",
      body,
    }),
  });

describe("a table read by its type", () => {
  it("reads the table of a type for a picker, a select of tables and a read-only part", () => {
    const { screens, problems } = read([
      { type: "picker", name: "g", label: "Group", rows: { tool: "type", type: "groups" } },
      {
        type: "field",
        document: "d.json",
        path: "a",
        label: "Table",
        control: "select",
        from: { tool: "tables", type: "groups" },
      },
      { type: "typed-table", tableType: "groups", label: "Groups", needs: ["name"] },
    ]);
    expect(problems).toEqual([]);
    expect(screens[0]?.body[0]).toMatchObject({ rows: { tool: "type", type: "groups" } });
    expect(screens[0]?.body[1]).toMatchObject({ from: { tool: "tables", type: "groups" } });
    expect(screens[0]?.body[2]).toMatchObject({ type: "typed-table", needs: ["name"] });
  });

  it("asks no column of a typed table by default", () => {
    const { screens } = read([{ type: "typed-table", tableType: "groups", label: "Groups" }]);
    expect(screens[0]?.body[0]).toMatchObject({ needs: [] });
  });

  it("refuses a type that is not the bare name of a type, and a table beside a type", () => {
    const type = (value: string) => ({
      type: "picker",
      name: "g",
      label: "G",
      rows: { tool: "type", type: value },
    });
    expect(read([type("Groups")]).problems).not.toEqual([]);
    expect(read([type("a:groups")]).problems).not.toEqual([]);
    expect(
      read([
        {
          type: "picker",
          name: "g",
          label: "G",
          rows: { tool: "type", type: "groups", table: "t" },
        },
      ]).problems,
    ).not.toEqual([]);
    expect(read([{ type: "typed-table", tableType: "x y", label: "G" }]).problems).not.toEqual([]);
  });
});

describe("a table read by its type from another extension", () => {
  it("names the extension that brings the type, on the three forms", () => {
    const { screens, problems } = read([
      {
        type: "picker",
        name: "g",
        label: "G",
        rows: { tool: "type", type: "groups", extension: "neithly-com--scope" },
      },
      {
        type: "field",
        document: "d.json",
        path: "a",
        label: "Table",
        control: "select",
        from: { tool: "tables", type: "groups", extension: "neithly-com--scope" },
      },
      {
        type: "typed-table",
        tableType: "groups",
        extension: "neithly-com--scope",
        label: "Groups",
      },
    ]);
    expect(problems).toEqual([]);
    expect(screens[0]?.body[0]).toMatchObject({ rows: { extension: "neithly-com--scope" } });
    expect(screens[0]?.body[1]).toMatchObject({ from: { extension: "neithly-com--scope" } });
    expect(screens[0]?.body[2]).toMatchObject({ extension: "neithly-com--scope" });
  });

  it("refuses an extension key that is not valid", () => {
    const rows = (extension: string) => ({
      type: "picker",
      name: "g",
      label: "G",
      rows: { tool: "type", type: "groups", extension },
    });
    expect(read([rows("Scope")]).problems).not.toEqual([]);
    expect(read([rows("neithly-com/scope")]).problems).not.toEqual([]);
    expect(
      read([{ type: "typed-table", tableType: "groups", extension: "a b", label: "G" }]).problems,
    ).not.toEqual([]);
  });
});
