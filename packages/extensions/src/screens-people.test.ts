import { describe, expect, it } from "vitest";

import { readScreens } from "./screens";

const screen = (rows: unknown) => ({
  ui: 1,
  id: "who",
  title: "Who",
  at: "ui.project-page@1",
  body: [{ type: "picker", name: "person", label: "Person", rows }],
});
const read = (rows: unknown) => readScreens({ "p.screen.json": JSON.stringify(screen(rows)) });

describe("the rows of a picker (#2262)", () => {
  it("reads the people of the project, with no table named", () => {
    const { screens, problems } = read({ tool: "people" });
    expect(problems).toEqual([]);
    expect(screens[0]?.body[0]).toMatchObject({ rows: { tool: "people" } });
  });

  it("still reads a table, its label and its value, `id` by default", () => {
    const { screens, problems } = read({ table: "members", label: "name" });
    expect(problems).toEqual([]);
    expect(screens[0]?.body[0]).toMatchObject({
      rows: { table: "members", label: "name", value: "id" },
    });
  });

  it("refuses the people of the project with a table beside it, and any other tool", () => {
    expect(read({ tool: "people", table: "members", label: "name" }).problems).not.toEqual([]);
    expect(read({ tool: "people", table: "members" }).problems).not.toEqual([]);
    expect(read({ tool: "teams" }).problems).not.toEqual([]);
  });
});
