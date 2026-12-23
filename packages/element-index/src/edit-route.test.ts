import { describe, expect, it } from "vitest";

import { createWorkflow, type NewRouteMethod } from "./create-workflow";
import { editRoute } from "./edit-route";
import type { WorkflowRoute } from "./edit-route-setting";

const MODULE = {
  path: "apps/api/src/orders/orders.module.ts",
  text: `import { Module } from "@nestjs/common";

@Module({ providers: [] })
export class OrdersModule {}
`,
};

/** A workflow and its controller as the creation writes them. */
function created(method: NewRouteMethod, path: string, access: "key" | "user" = "key") {
  const made = createWorkflow(
    {
      folder: "apps/api/src/orders",
      slug: "finish",
      name: "Finish",
      trigger: { type: "http", method, path, access },
    },
    MODULE,
    {
      path: "apps/api/src/orders/orders.controller.ts",
      className: "OrdersController",
      listed: false,
      text: undefined,
    },
    { documented: true, keyed: true, users: true },
  );
  if (!("files" in made)) throw new Error(made.refused);
  const find = (end: string) => made.files.find((file) => file.path.endsWith(end))!;
  return { workflow: find(".workflow.ts"), controller: find(".controller.ts") };
}

function edit(files: ReturnType<typeof created>, route: WorkflowRoute) {
  const result = editRoute(files.workflow, files.controller, "FinishWorkflow", route);
  if (!("files" in result)) throw new Error(result.refused);
  return result.files.map((file) => file.text);
}

const flat = (text: string) =>
  text.replaceAll(/\s+/g, " ").replaceAll("( ", "(").replaceAll(", )", ")");

describe("editRoute", () => {
  it("writes the new method and path in the workflow and in its controller", () => {
    const [workflow, controller] = edit(created("POST", "/finish"), {
      method: "PUT",
      path: "/orders/finish",
    });
    expect(workflow).toContain('route: { method: "PUT", path: "/orders/finish" }');
    expect(controller).toContain('@Put("/orders/finish")');
    expect(controller).toContain("@ForKey()");
    expect(controller).toContain("@ApiOperation(operationOf(FinishWorkflow))");
    expect(controller).toContain('import { Body, Controller, Inject, Put } from "@nestjs/common";');
  });

  it("takes the input from the query once the method has no body", () => {
    const [, controller] = edit(created("POST", "/finish"), { method: "GET", path: "/finish" });
    expect(controller).toContain("@Query({ schema: finishInput }) query:");
    expect(controller).toContain(
      'import { Controller, Get, Inject, Query } from "@nestjs/common";',
    );
  });

  it("gives a parameter added to the path its field and its place in the method", () => {
    const [workflow, controller] = edit(created("POST", "/finish"), {
      method: "POST",
      path: "/sites/:id/finish",
    });
    expect(workflow).toContain("z.object({ id: z.uuid() })");
    expect(flat(controller!)).toContain(
      "@Param({ schema: z.object(finishInput.shape).pick({ id: true }) })",
    );
    expect(controller).toContain("Param, Post");
    expect(controller).toContain('import { z } from "zod";');
  });

  it("takes out the field of a parameter the path no longer has", () => {
    const [workflow, controller] = edit(created("POST", "/sites/:siteId"), {
      method: "POST",
      path: "/sites/:clientId",
    });
    expect(workflow).toContain("z.object({ clientId: z.uuid() })");
    expect(flat(controller!)).toContain('Pick<z.output<typeof finishInput>, "clientId">');
  });

  it("keeps a field the workflow reads, and one whose type was changed", () => {
    const files = created("POST", "/sites/:code");
    files.workflow.text = files.workflow.text.replace(
      "code: z.string()",
      "code: z.string().min(2)",
    );
    const [workflow] = edit(files, { method: "POST", path: "/sites" });
    expect(workflow).toContain("code: z.string().min(2)");
  });

  it.each(["/finish", "/sites/:id/finish"])(
    "keeps the signed-in user that %s gives to its workflow",
    (path) => {
      const [workflow, controller] = edit(created("POST", path, "user"), {
        method: "GET",
        path: "/teams/:id/finish",
      });
      expect(workflow).toContain('route: { method: "GET", path: "/teams/:id/finish" }');
      expect(controller).toContain("@ForUser()");
      expect(flat(controller!)).toContain(
        "@Caller() currentUser: CurrentUser) { return this.workflows.run(FinishWorkflow, { ...query, ...params }, currentUser);",
      );
    },
  );

  it("changes nothing when the route is the one already said", () => {
    expect(edit(created("POST", "/finish"), { method: "POST", path: "/finish" })).toEqual([]);
  });

  it.each([
    ["finish", "The path starts with /"],
    ["/sites/a:id", "A path parameter is written :name"],
  ])("refuses the path %s", (path, message) => {
    const files = created("POST", "/finish");
    const result = editRoute(files.workflow, files.controller, "FinishWorkflow", {
      method: "POST",
      path,
    });
    expect(result).toEqual({ refused: expect.stringContaining(message) });
  });

  it.each<[string, (controller: string) => string, string]>([
    [
      "a method changed by hand",
      (text) =>
        text.replace("return this.workflows", "console.log(body);\n    return this.workflows"),
      "changed by hand",
    ],
    [
      "a path said otherwise",
      (text) => text.replace('"/finish"', '"/done"'),
      "do not say the same",
    ],
    [
      "no method that runs it",
      (text) => text.replace(".run(FinishWorkflow", ".run(Other"),
      "No method",
    ],
    [
      "a route the controller already serves",
      (text) => text.replace("  constructor", '  @Post("/taken")\n  other() {}\n\n  constructor'),
      "already serves",
    ],
    [
      "a route that differs only by the name of its parameter",
      (text) => text.replace("  constructor", '  @Post("/:other")\n  other() {}\n\n  constructor'),
      "already serves",
    ],
  ])("refuses %s", (name, change, message) => {
    const files = created("POST", "/finish");
    files.controller.text = change(files.controller.text);
    const result = editRoute(files.workflow, files.controller, "FinishWorkflow", {
      method: "POST",
      path: name.includes("parameter") ? "/:id" : "/taken",
    });
    expect(result).toEqual({ refused: expect.stringContaining(message) });
  });
});
