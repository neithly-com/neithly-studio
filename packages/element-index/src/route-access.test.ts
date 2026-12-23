import { describe, expect, it } from "vitest";

import { indexProject } from "./project";
import { routeAccessOf, withRouteAccess } from "./route-access";

const PATH = "apps/api/src/orders/orders.controller.ts";

const controller = (...decorators: string[]) => ({
  path: PATH,
  text: `import { Body, Controller, Inject, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";

${decorators.some((line) => line.includes("ForKey")) ? 'import { ForKey } from "#src/apps/api-key.guard";\n' : ""}import { checkoutInput, CheckoutWorkflow } from "#src/orders/workflows/checkout.workflow";
import { Workflows } from "#src/workflows/workflows.module";

@ApiTags("orders")
@Controller()
export class OrdersController {
  constructor(@Inject(Workflows) private readonly workflows: Workflows) {}

  @Post("/checkout")
${decorators.map((line) => `  ${line}\n`).join("")}  async checkout(@Body({ schema: checkoutInput }) body: z.output<typeof checkoutInput>) {
    return this.workflows.run(CheckoutWorkflow, body);
  }

  @Post("/other")
  async other(@Body({ schema: checkoutInput }) body: z.output<typeof checkoutInput>) {
    return this.workflows.run(OtherWorkflow, body);
  }
}
`,
});

describe("who may call a route, as its controller says it", () => {
  it("reads the key on the method that runs the workflow, and public where there is none", () => {
    expect(routeAccessOf(controller("@ForKey()"), "CheckoutWorkflow")).toBe("key");
    expect(routeAccessOf(controller(), "CheckoutWorkflow")).toBe("public");
    // The other method is not the one asked about.
    expect(routeAccessOf(controller("@ForKey()"), "OtherWorkflow")).toBe("public");
    expect(routeAccessOf(controller(), "MissingWorkflow")).toBeUndefined();
  });

  it("protects a route with @ForKey() under its decorators, and imports the guard", () => {
    const result = withRouteAccess(controller(), "CheckoutWorkflow", "key");

    expect(result).toEqual({ text: controller("@ForKey()").text });
  });

  it("makes a route public: the decorator goes, and its import with it, the other method untouched", () => {
    const result = withRouteAccess(controller("@ForKey()"), "CheckoutWorkflow", "public");

    expect(result).toEqual({ text: controller().text });
  });

  it("changes nothing when the route already is as asked", () => {
    expect(withRouteAccess(controller("@ForKey()"), "CheckoutWorkflow", "key")).toEqual({
      text: controller("@ForKey()").text,
    });
    expect(withRouteAccess(controller(), "CheckoutWorkflow", "public")).toEqual({
      text: controller().text,
    });
  });

  it("refuses a workflow no method runs", () => {
    expect(withRouteAccess(controller(), "MissingWorkflow", "key")).toEqual({
      refused: expect.stringContaining("MissingWorkflow"),
    });
  });
});

describe("a route that asks for a signed-in user (ADR 0069)", () => {
  const asked = (text: string, workflow = "CheckoutWorkflow") => {
    const result = withRouteAccess({ path: PATH, text }, workflow, "user");
    if ("refused" in result) throw new Error(result.refused);
    return result.text;
  };

  it("marks it @ForUser(), and gives the caller to its workflow after the input", () => {
    const text = asked(controller().text);

    expect(text).toContain(
      `  @Post("/checkout")
  @ForUser()
  async checkout(@Body({ schema: checkoutInput }) body: z.output<typeof checkoutInput>, @Caller() currentUser: CurrentUser) {
    return this.workflows.run(CheckoutWorkflow, body, currentUser);`,
    );
    expect(text).toContain(
      'import { Caller, type CurrentUser, ForUser } from "#src/apps/user.guard";',
    );
    expect(text).toContain("return this.workflows.run(OtherWorkflow, body);");
    expect(routeAccessOf({ path: PATH, text }, "CheckoutWorkflow")).toBe("user");
  });

  it("takes the place of the key, and gives it back, with nothing left behind", () => {
    const keyed = controller("@ForKey()").text;
    const text = asked(keyed);

    expect(text).not.toContain("ForKey");
    expect(withRouteAccess({ path: PATH, text }, "CheckoutWorkflow", "key")).toEqual({
      text: keyed,
    });
    expect(withRouteAccess({ path: PATH, text }, "CheckoutWorkflow", "public")).toEqual({
      text: controller().text,
    });
  });

  it("keeps the roles of a route that already asks for a user", () => {
    const text = asked(controller().text).replace("@ForUser()", '@ForUser({ roles: ["Manager"] })');

    expect(asked(text)).toBe(text);
  });

  it("leaves the imports another route still reads", () => {
    const both = asked(asked(controller().text), "OtherWorkflow");
    const result = withRouteAccess({ path: PATH, text: both }, "CheckoutWorkflow", "public");

    expect(result).toEqual({ text: asked(controller().text, "OtherWorkflow") });
  });

  it("refuses to take away a caller the code of the route reads", () => {
    const text = asked(controller().text).replace(
      "    return this.workflows.run(CheckoutWorkflow",
      "    console.log(currentUser.id);\n    return this.workflows.run(CheckoutWorkflow",
    );

    expect(withRouteAccess({ path: PATH, text }, "CheckoutWorkflow", "public")).toEqual({
      refused: expect.stringContaining("currentUser"),
    });
  });
});

describe("the access of the routes in the index of a project", () => {
  const workflow = (name: string, path: string) => ({
    path: `apps/api/src/orders/workflows/${name}.workflow.ts`,
    text: `import { Workflow } from "#src/workflows/workflow.decorator";

@Workflow({ slug: "${name}", trigger: { type: "http", method: "POST", path: "${path}" }, input: schema })
export class ${name[0]!.toUpperCase()}${name.slice(1)}Workflow {
  async run(input: Input) {
    return input;
  }
}
`,
  });

  it("says on each HTTP workflow who may call its route, public when nothing guards it", () => {
    const files = (guard: string) => [
      workflow("checkout", "/checkout"),
      workflow("other", "/other"),
      controller(guard),
    ];
    const accessOf = (guard: string) =>
      Object.fromEntries(
        indexProject(files(guard))
          .elements.filter((element) => element.kind === "workflow")
          .map((element) => [element.slug, element.access]),
      );
    expect(accessOf("@ForKey()")).toEqual({ checkout: "key", other: "public" });
    expect(accessOf("@ForUser()")).toEqual({ checkout: "user", other: "public" });
    expect(accessOf("")).toEqual({ checkout: "public", other: "public" });
  });
});
