import { describe, expect, it } from "vitest";

import {
  ACTIONS_WIDTH,
  COLUMN_WIDTH,
  FIRST_COLUMN,
  LEADING_WIDTH,
  tableWidth,
} from "#src/components/extension-screens/grid-size";

describe("the width of a windowed table", () => {
  it("counts the title, the fields beside it, the columns and the actions", () => {
    expect(tableWidth({ leading: 2, columns: 1000, usedBy: false, actions: true })).toBe(
      FIRST_COLUMN + 2 * LEADING_WIDTH + 1000 + ACTIONS_WIDTH,
    );
  });

  it("counts the column of what uses a row only when there is one", () => {
    const without = tableWidth({ leading: 0, columns: 0, usedBy: false, actions: false });
    expect(without).toBe(FIRST_COLUMN);
    expect(tableWidth({ leading: 0, columns: 0, usedBy: true, actions: false })).toBe(
      without + COLUMN_WIDTH,
    );
  });
});
