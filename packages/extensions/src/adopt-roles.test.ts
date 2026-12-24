import { describe, expect, it } from "vitest";

import { adoptRoles, markScoped, oldRoleNames } from "./adopt-roles";

const shipped = JSON.stringify({
  version: 1,
  adminBypass: true,
  defaultRole: "r_user",
  tables: [],
  roles: [
    { id: "r_admin", name: "Admin", system: true },
    { id: "r_user", name: "User" },
  ],
  rules: {},
});

describe("adoptRoles", () => {
  it("reads the names of ROLES, whatever the quotes", () => {
    expect(oldRoleNames(`export const ROLES = ["admin", 'editor'] as const;`)).toEqual([
      "admin",
      "editor",
    ]);
    expect(oldRoleNames(`export const ROLES = [] as const;`)).toEqual([]);
    expect(oldRoleNames(undefined)).toEqual([]);
  });

  it("adds the roles the project had under Admin, with ids that do not change", () => {
    const text = adoptRoles(
      shipped,
      `export const ROLES = ["admin", "Shop Manager", "user"] as const;`,
    );
    const roles = JSON.parse(text).roles;
    expect(roles).toEqual([
      { id: "r_admin", name: "Admin", system: true },
      { id: "r_user", name: "User" },
      { id: "r_shop_manager", name: "Shop Manager", parent: "r_admin" },
    ]);
  });

  it("keeps the shipped file as it is when there is no role to adopt", () => {
    expect(adoptRoles(shipped, `export const ROLES = [] as const;`)).toBe(shipped);
  });

  it("gives another id to a name that would take one already taken", () => {
    const text = adoptRoles(shipped, `export const ROLES = ["a-b", "a b"] as const;`);
    expect(JSON.parse(text).roles.map((role: { id: string }) => role.id)).toEqual([
      "r_admin",
      "r_user",
      "r_a_b",
      "r_a_b_2",
    ]);
  });
});

describe("markScoped", () => {
  it("marks the rules file as narrowed by Scope, once", () => {
    const marked = markScoped(shipped)!;
    expect(JSON.parse(marked).scoped).toBe(true);
    expect(markScoped(marked)).toBe(marked);
  });

  it("leaves a file that cannot be read to the check of the project", () => {
    expect(markScoped("{ nope")).toBeUndefined();
  });
});
