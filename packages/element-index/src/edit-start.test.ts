import { describe, expect, it } from "vitest";

import { createWorkflow, type NewTrigger } from "./create-workflow";
import { changeStart } from "./edit-start";

const MODULE = {
  path: "apps/api/src/orders/orders.module.ts",
  text: `import { Module } from "@nestjs/common";

@Module({ providers: [] })
export class OrdersModule {}
`,
};

const CONTROLLER = {
  path: "apps/api/src/orders/orders.controller.ts",
  className: "OrdersController",
  listed: false,
};

const HTTP: NewTrigger = { type: "http", method: "POST", path: "/finish", access: "key" };
const CRON: NewTrigger = { type: "cron", schedule: "0 3 * * *", timezone: "Europe/Paris" };
const EVENT: NewTrigger = {
  type: "event",
  event: {
    variable: "orderPaid",
    name: "order.paid",
    path: "apps/api/src/orders/order-paid.event.ts",
  },
};

/** A workflow, its module and its controller as the creation writes them. */
function created(trigger: NewTrigger) {
  const made = createWorkflow(
    { folder: "apps/api/src/orders", slug: "finish", name: "Finish", trigger },
    MODULE,
    { ...CONTROLLER, text: undefined },
    { documented: true, keyed: true, scheduled: true },
  );
  if (!("files" in made)) throw new Error(made.refused);
  const find = (end: string) => made.files.find((file) => file.path.endsWith(end));
  return {
    workflow: find(".workflow.ts")!,
    module: find(".module.ts") ?? MODULE,
    controller: find(".controller.ts")?.text,
  };
}

function change(files: ReturnType<typeof created>, trigger: NewTrigger, scheduled = true) {
  return changeStart({
    workflow: files.workflow,
    className: "FinishWorkflow",
    trigger,
    module: files.module,
    controller: { ...CONTROLLER, text: files.controller },
    documented: true,
    keyed: true,
    scheduled,
  });
}

function changed(from: NewTrigger, to: NewTrigger) {
  const result = change(created(from), to);
  if (!("files" in result)) throw new Error(result.refused);
  return Object.fromEntries(
    result.files.map((file) => [file.path.split(".").at(-2)!, file.text] as const),
  );
}

describe("changeStart", () => {
  it.each([
    ["a request", HTTP],
    ["an event", EVENT],
  ])("starts on a schedule a workflow that %s started, with an empty input", (_, from) => {
    const { workflow, controller } = changed(from, CRON);
    expect(workflow).toContain(
      'trigger: { type: "cron", schedule: "0 3 * * *", timezone: "Europe/Paris" }',
    );
    expect(workflow).toMatch(/const finishInput = z\.object\(\{\}\);\n(.*\n)*type Input/);
    expect(workflow).toContain("input: finishInput,");
    expect(workflow).not.toContain("route:");
    expect(workflow).not.toContain("orderPaid");
    if (from.type === "http") {
      expect(controller).not.toContain("finish");
      expect(controller).not.toContain("Workflows");
      expect(controller).not.toContain("Post");
    } else {
      expect(controller).toBeUndefined();
    }
  });

  it.each([
    ["a schedule", CRON],
    ["an event", EVENT],
  ])("adds the route of a workflow that %s started", (_, from) => {
    const { workflow, controller, module } = changed(from, HTTP);
    expect(workflow).toContain('trigger: { type: "http" }');
    expect(workflow).toContain("export const finishInput = z.object({});");
    expect(workflow).toContain('route: { method: "POST", path: "/finish" }');
    expect(workflow).not.toContain("orderPaid");
    expect(controller).toContain('@Post("/finish")');
    expect(controller).toContain("this.workflows.run(FinishWorkflow, body)");
    expect(module).toContain("controllers: [OrdersController]");
  });

  it.each([
    ["a request", HTTP],
    ["a schedule", CRON],
  ])("takes the input of the event for a workflow that %s started", (_, from) => {
    const { workflow, controller } = changed(from, EVENT);
    expect(workflow).toContain('trigger: { type: "event", event: orderPaid.name }');
    expect(workflow).toContain("input: orderPaid.schema,");
    expect(workflow).toContain("type Input = z.output<typeof orderPaid.schema>;");
    expect(workflow).toContain('import { orderPaid } from "#src/orders/order-paid.event";');
    expect(workflow).not.toContain("finishInput");
    expect(workflow).not.toContain("route:");
    if (from.type === "http") expect(controller).not.toContain("finish");
  });

  it("writes a new schedule over the old one, and nothing else", () => {
    const files = created(CRON);
    const result = change(files, { type: "cron", schedule: "*/5 * * * *", timezone: "UTC" });
    expect(result).toEqual({
      files: [
        {
          path: files.workflow.path,
          text: files.workflow.text.replace(
            '"0 3 * * *", timezone: "Europe/Paris"',
            '"*/5 * * * *", timezone: "UTC"',
          ),
          added: false,
        },
      ],
    });
  });

  it("refuses a schedule of other than five fields", () => {
    expect(
      change(created(CRON), { ...CRON, type: "cron", schedule: "0 3 * *", timezone: "UTC" }),
    ).toHaveProperty("refused");
  });

  it("takes the signed-in user off a workflow whose route goes", () => {
    const made = createWorkflow(
      {
        folder: "apps/api/src/orders",
        slug: "finish",
        name: "Finish",
        trigger: { type: "http", method: "POST", path: "/finish", access: "user" },
      },
      MODULE,
      { ...CONTROLLER, text: undefined },
      { keyed: true, users: true },
    );
    if (!("files" in made)) throw new Error(made.refused);
    const find = (end: string) => made.files.find((file) => file.path.endsWith(end))!;
    const result = change(
      {
        workflow: find(".workflow.ts"),
        module: find(".module.ts"),
        controller: find(".controller.ts").text,
      },
      CRON,
    );
    if (!("files" in result)) throw new Error(result.refused);
    const [workflow, controller] = result.files.map((file) => file.text);
    expect(workflow).toContain("implements WorkflowRun<Input> {");
    expect(workflow).not.toContain("CurrentUser");
    expect(controller).not.toContain("user.guard");
  });

  it("refuses a schedule the engine of the project does not serve", () => {
    expect(change(created(HTTP), CRON, false)).toHaveProperty("refused");
  });

  it("refuses the start it already has", () => {
    expect(change(created(HTTP), HTTP)).toEqual({
      refused: "This workflow already starts this way.",
    });
  });

  it("refuses to take off a route changed by hand", () => {
    const files = created(HTTP);
    files.controller = files.controller!.replace("return ", "console.log(1);\n    return ");
    expect(change(files, CRON)).toHaveProperty("refused");
  });
});
