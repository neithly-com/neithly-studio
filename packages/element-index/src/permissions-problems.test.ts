import { describe, expect, it } from "vitest";

import { permissionsProblems } from "./permissions-problems";

const FILE = JSON.stringify({
  defaultRole: "r_user",
  roles: [
    { id: "r_admin", name: "Admin" },
    { id: "r_user", name: "User" },
    { id: "r_mgr", name: "Manager" },
  ],
});
const route = (roles: string[]) => ({
  path: "apps/api/src/orders.controller.ts",
  route: "POST /orders",
  roles,
});
const codes = (problems: { code: string }[]) => problems.map((problem) => problem.code);

describe("the roles of the code against the rules file (ADR 0092)", () => {
  it("says nothing when the project has no rules file", () => {
    expect(permissionsProblems({ file: undefined, asked: [route(["Ghost"])] })).toEqual([]);
  });

  it("flags a file that cannot be read, which would stop the application", () => {
    expect(codes(permissionsProblems({ file: "{", asked: [] }))).toEqual(["permissions-file"]);
    expect(codes(permissionsProblems({ file: '{"roles":[{"id":1}]}', asked: [] }))).toEqual([
      "permissions-file",
    ]);
  });

  it("flags a route that asks for a role the file does not have", () => {
    const found = permissionsProblems({ file: FILE, asked: [route(["Manager", "Ghost"])] });
    expect(codes(found)).toEqual(["unknown-role"]);
    expect(found[0]).toMatchObject({
      severity: "error",
      path: "apps/api/src/orders.controller.ts",
    });
  });

  it("warns of a route that asks for the default role: people with none now pass it", () => {
    const found = permissionsProblems({ file: FILE, asked: [route(["User"])] });
    expect(codes(found)).toEqual(["default-role-asked"]);
    expect(found[0]?.severity).toBe("warning");
  });

  it("warns of rules that name a role id the file does not have", () => {
    const file = JSON.stringify({
      ...JSON.parse(FILE),
      rules: { clients: { r_mgr: {}, r_gone: {} } },
    });
    expect(codes(permissionsProblems({ file, asked: [] }))).toEqual(["unknown-rule-role"]);
  });

  it("warns of a role of ROLES the file left out, and of none that it has", () => {
    const found = permissionsProblems({ file: FILE, asked: [], codeRoles: ["Manager", "Seller"] });
    expect(codes(found)).toEqual(["code-role-missing"]);
  });
});

describe("the project index with a rules file", () => {
  const controller = `import { Controller, Post } from "@nestjs/common";
@Controller("orders")
export class OrdersController {
  @Post()
  @ForUser({ roles: ["Ghost", "Manager"] })
  create() { return this.engine.run(OrderWorkflow, {}); }
}`;
  it("judges the roles a route asks for against data/permissions.json, and only then", async () => {
    const { indexProject } = await import("./project");
    const files = [{ path: "apps/api/src/orders.controller.ts", text: controller }];
    const without = indexProject(files).problems.filter((each) => each.code === "unknown-role");
    expect(without).toEqual([]);
    const withRules = indexProject([
      ...files,
      { path: "packages/neithly-com--permissions/data/permissions.json", text: FILE },
    ]);
    expect(withRules.problems.filter((each) => each.code === "unknown-role")).toHaveLength(1);
  });

  it("says Scope installed without the mark, and the mark without Scope", async () => {
    const { permissionsProblems } = await import("./permissions-problems");
    const marked = JSON.stringify({ ...JSON.parse(FILE), scoped: true });
    const codes = (file: string, scopeInstalled: boolean) =>
      permissionsProblems({ file, asked: [], scopeInstalled }).map((each) => each.code);
    expect(codes(FILE, true)).toContain("scope-unmarked");
    expect(codes(marked, false)).toContain("scope-gone");
    expect(codes(marked, true)).toEqual([]);
    expect(codes(FILE, false)).toEqual([]);
    // Nothing is said when the project is not read for Scope at all.
    expect(permissionsProblems({ file: marked, asked: [] }).map((each) => each.code)).toEqual([]);
  });

  it("reads that Scope is installed from the list the tool wrote, not from a file of Scope", async () => {
    const { indexProject } = await import("./project");
    const rules = {
      path: "packages/neithly-com--permissions/data/permissions.json",
      text: FILE,
    };
    const list = (slugs: string[]) => ({
      path: "apps/api/src/extensions.ts",
      text: slugs.map((slug) => `  {\n    slug: "${slug}",\n  },`).join("\n"),
    });
    const codes = (files: { path: string; text: string }[]) =>
      indexProject(files).problems.map((each) => each.code);
    expect(codes([rules, list(["neithly-com--scope"])])).toContain("scope-unmarked");
    expect(codes([rules, list(["neithly-com--permissions"])])).not.toContain("scope-unmarked");
    // No list read: nothing is said about Scope.
    expect(codes([rules])).not.toContain("scope-unmarked");
  });
});
