import { describe, expect, it } from "vitest";

import { cleanRole, rolesOf, sameRole, withRoles } from "./roles";
import { routeRolesOf, withRouteAccess, withRouteRoles } from "./route-access";

const file = (list: string) => `/** The roles. */
export const ROLES = ${list} as const satisfies readonly string[];

export type Role = (typeof ROLES)[number];
`;

describe("the roles of a project", () => {
  it("are read from their file, none at first", () => {
    expect(rolesOf(file("[]"))).toEqual([]);
    expect(rolesOf(file('["Gérante", "Vendeur"]'))).toEqual(["Gérante", "Vendeur"]);
    expect(rolesOf(file("[...OTHERS]"))).toBeUndefined();
    expect(rolesOf("export {};\n")).toBeUndefined();
  });

  it("get those they lack after the others, and nothing else changes", () => {
    expect(withRoles(file("[]"), ["Gérante"])).toEqual({ text: file('["Gérante"]') });
    expect(withRoles(file('["Gérante"]'), ["Gérante", 'Le "chef"'])).toEqual({
      text: file(String.raw`["Gérante", "Le \"chef\""]`),
    });
    expect(withRoles(file('["Gérante"]'), ["Gérante"])).toEqual({ text: file('["Gérante"]') });
  });

  it("are left to the Code view when they are no list of names", () => {
    expect(withRoles(file("[...OTHERS]"), ["Gérante"])).toHaveProperty("refused");
    expect(withRoles("export {};\n", ["Gérante"])).toHaveProperty("refused");
  });

  it("are the same whatever their capitals, and kept without stray spaces", () => {
    expect(cleanRole("  Chef   d'équipe ")).toBe("Chef d'équipe");
    expect(cleanRole("x".repeat(60))).toHaveLength(40);
    expect(cleanRole(`${"x".repeat(39)} yz`)).toBe("x".repeat(39));
    expect(sameRole("GÉRANTE", "gérante")).toBe(true);
    expect(sameRole("Gérante", "Gerant")).toBe(false);
  });
});

const PATH = "apps/api/src/orders/orders.controller.ts";
const controller = (guard: string) => ({
  path: PATH,
  text: `import { Caller, type CurrentUser, ForUser } from "#src/apps/user.guard";

@Controller()
export class OrdersController {
  @Post("/checkout")
  ${guard}
  async checkout(@Body() body: Input, @Caller() currentUser: CurrentUser) {
    return this.workflows.run(CheckoutWorkflow, body, currentUser);
  }
}
`,
});

describe("the roles a route accepts", () => {
  it("are read on the method that runs the workflow", () => {
    const roles = (guard: string) => routeRolesOf(controller(guard), "CheckoutWorkflow");
    expect(roles("@ForUser()")).toEqual([]);
    expect(roles('@ForUser({ roles: ["Gérante", "Vendeur"] })')).toEqual(["Gérante", "Vendeur"]);
    expect(roles("@ForUser({ roles: MANAGERS })")).toBeUndefined();
    expect(roles("@ForUser({ ...rules })")).toBeUndefined();
    expect(roles("@ForKey()")).toBeUndefined();
  });

  it("are written, changed and taken off, and nothing else moves", () => {
    const write = (guard: string, roles: string[]) =>
      withRouteRoles(controller(guard), "CheckoutWorkflow", roles);
    const one = '@ForUser({ roles: ["Gérante"] })';
    expect(write("@ForUser()", ["Gérante"])).toEqual({ text: controller(one).text });
    expect(write(one, ["Gérante", "Vendeur"])).toEqual({
      text: controller('@ForUser({ roles: ["Gérante", "Vendeur"] })').text,
    });
    expect(write(one, [])).toEqual({ text: controller("@ForUser()").text });
  });

  it("are refused on roles written in code, and on a route that asks for no user", () => {
    for (const guard of ["@ForUser({ roles: MANAGERS })", "@ForKey()"]) {
      expect(withRouteRoles(controller(guard), "CheckoutWorkflow", ["Gérante"])).toHaveProperty(
        "refused",
      );
    }
  });

  it("go with the access they belong to", () => {
    const left = withRouteAccess(
      controller('@ForUser({ roles: ["Gérante"] })'),
      "CheckoutWorkflow",
      "key",
    );
    expect(left).toHaveProperty("text", expect.not.stringContaining("Gérante"));
  });
});
