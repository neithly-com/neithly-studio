import { describe, expect, it } from "vitest";

import { columnOfRow, emptyColumnRow } from "#src/components/table-columns";

// #1284: a new unique text can ignore letter case, and nothing else can.
describe("columnOfRow and the uniqueness that ignores letter case", () => {
  const row = { ...emptyColumnRow(1), name: "email", type: "string" as const, unique: true };

  it("carries ignoreCase on a unique text", () => {
    expect(columnOfRow({ ...row, ignoreCase: true }, [])).toMatchObject({
      unique: true,
      ignoreCase: true,
    });
  });

  it("leaves it out when the column is not unique, or is not a text, or is a list", () => {
    expect(columnOfRow({ ...row, unique: false, ignoreCase: true }, [])).not.toHaveProperty(
      "ignoreCase",
    );
    expect(columnOfRow({ ...row, type: "int", ignoreCase: true }, [])).not.toHaveProperty(
      "ignoreCase",
    );
    expect(columnOfRow({ ...row, array: true, ignoreCase: true }, [])).not.toHaveProperty(
      "ignoreCase",
    );
  });
});
