import { describe, expect, it } from "vitest";

import { WARNING_TEXT } from "#src/components/checks-status";

describe("the texts of the migration warnings", () => {
  it("say what a dropped schema takes with it, the workflow engine's apart (H8)", () => {
    expect(WARNING_TEXT.drop_schema("extra")).toBe(
      "schéma supprimé, avec toutes ses tables et leurs lignes",
    );
    expect(WARNING_TEXT.drop_schema("wf")).toContain("tables du moteur de workflows");
  });
});
