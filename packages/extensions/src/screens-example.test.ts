import { describe, expect, it } from "vitest";

import { readScreens } from "./screens";
import { PERMISSIONS_SCREEN, SCOPE_COLUMN } from "./screens-example";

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
});
