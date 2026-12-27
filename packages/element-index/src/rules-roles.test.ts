import { describe, expect, it } from "vitest";

import { rolesOfRules, withRulesRoles } from "./rules-roles";

const FILE = JSON.stringify({
  version: 1,
  roles: [
    { id: "r_admin", name: "Admin", system: true },
    { id: "r_user", name: "User" },
  ],
});

describe("the roles of the rules file", () => {
  it("lists the names, and says nothing of a file it cannot read", () => {
    expect(rolesOfRules(FILE)).toEqual(["Admin", "User"]);
    expect(rolesOfRules("{ nope")).toBeUndefined();
    expect(rolesOfRules("{}")).toBeUndefined();
  });

  it("adds a role typed in the editor under Admin, keeps the same one whatever its capitals", () => {
    const added = withRulesRoles(FILE, ["Shop Manager", "user"]);
    expect("text" in added && JSON.parse(added.text).roles).toEqual([
      { id: "r_admin", name: "Admin", system: true },
      { id: "r_user", name: "User" },
      { id: "r_shop_manager", name: "Shop Manager", parent: "r_admin" },
    ]);
    expect(withRulesRoles(FILE, ["User"])).toEqual({ text: FILE });
  });

  it("refuses a file it cannot read, with a sentence, and writes nothing", () => {
    expect(withRulesRoles("{ nope", ["X"])).toEqual({
      refused: "data/permissions.json cannot be read",
    });
  });
});
