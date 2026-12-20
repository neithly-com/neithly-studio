import { describe, expect, it } from "vitest";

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
