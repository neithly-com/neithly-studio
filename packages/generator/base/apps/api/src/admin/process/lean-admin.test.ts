import { describe, expect, it } from "vitest";

import { createLeanAdmin } from "#src/admin/process/lean-admin";

describe("the admin API of an app with no engine", () => {
  it("lists what it serves, and says it lists all of it", async () => {
    const meta = await createLeanAdmin({
      app: { id: "api" },
      branch: null,
      commit: null,
      tables: false,
    }).meta();

    expect(meta.features).toContain("explicit");
    expect(meta.features).toContain("app");
    // None of the features of the engine, which the console would ask for.
    expect(meta.features).not.toContain("runs");
    expect(meta.features).not.toContain("workflows");
    expect(meta.features).not.toContain("tables");
    expect(meta.test).toBe(false);
  });

  it("adds the tables when the project has a database", async () => {
    const { features } = await createLeanAdmin({
      app: { id: "api" },
      branch: null,
      commit: null,
      tables: true,
    }).meta();

    expect(features).toEqual(
      expect.arrayContaining(["tables", "tables.values", "tables.private", "rows.groups"]),
    );
  });
});
