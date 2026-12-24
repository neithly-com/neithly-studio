import { describe, expect, it } from "vitest";

import { readFile } from "./index";

// #510: the methods of a function and of a controller are drawn as a workflow is.

describe("the flows of a file", () => {
  it("gives each step of a function its outline", () => {
    const file = readFile(
      "apps/api/src/billing/functions/invoices.function.ts",
      `@WorkflowFunction({ slug: "invoices" })
export class Invoices {
  @Step()
  async send(id: string) {
    if (id === "") {
      throw new Error("empty");
    }
    return id;
  }
}
`,
    );
    expect(file.flows).toHaveLength(1);
    const [flow] = file.flows!;
    expect(flow?.name).toBe("Invoices.send");
    expect(flow?.trigger).toEqual({ type: "manual" });
    expect(flow?.outline.map((node) => node.kind)).toContain("return");
  });

  it("gives each route of a controller the outline of its handler", () => {
    const file = readFile(
      "apps/api/src/orders/orders.controller.ts",
      `@Controller("orders")
export class OrdersController {
  @Get(":id")
  async one(id: string) {
    return id;
  }

  @Post()
  async create() {
    return null;
  }
}
`,
    );
    expect(file.flows?.map((flow) => [flow.name, flow.trigger])).toEqual([
      ["GET /orders/:id", { type: "http", method: "GET", path: "/orders/:id" }],
      ["POST /orders", { type: "http", method: "POST", path: "/orders" }],
    ]);
    expect(file.flows?.[0]?.outline.map((node) => node.kind)).toEqual(["return"]);
  });

  it("gives none to another file", () => {
    expect(readFile("apps/api/src/a.ts", "export const a = 1;\n").flows).toBeUndefined();
  });
});
