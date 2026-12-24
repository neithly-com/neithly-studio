import { describe, expect, it } from "vitest";

import { readScreens, screenProblems } from "./screens";
import { PERMISSIONS_EN, PERMISSIONS_SCREEN, SCOPE_COLUMN, SCOPE_EN } from "./screens-example";

describe("the example screens", () => {
  it("are valid with the format the tool reads", () => {
    const { screens, problems } = readScreens({
      "screens/permissions.screen.json": PERMISSIONS_SCREEN,
      "screens/scope-column.screen.json": SCOPE_COLUMN,
    });
    expect(problems).toEqual([]);
    expect(screens.map((each) => each.at)).toEqual([
      "ui.project-page@1",
      "permissions#matrix.column@1",
    ]);
  });

  it("have every key in English, in the language file of their own extension", () => {
    expect(
      screenProblems({
        "screens/permissions.screen.json": PERMISSIONS_SCREEN,
        "locales/en.json": PERMISSIONS_EN,
      }),
    ).toEqual([]);
    expect(
      screenProblems({
        "screens/scope-column.screen.json": SCOPE_COLUMN,
        "locales/en.json": SCOPE_EN,
      }),
    ).toEqual([]);
  });
});
