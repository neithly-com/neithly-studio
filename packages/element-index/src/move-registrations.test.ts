// A file moved to a folder of another module is listed by that module (R20, similar case): the
// workflow, its event and the route that runs it follow it, from the texts as the move leaves
// them once the imports are named at the new place.
import { describe, expect, it } from "vitest";

import { importsAfterMove } from "./move-imports";
import { reregisterMovedFile } from "./move-registrations";

const FROM = "apps/api/src/orders/orders.module.ts";
const TO = "apps/api/src/billing/billing.module.ts";
const CONTROLLER = "apps/api/src/orders/orders.controller.ts";
const MOVE = {
  from: "apps/api/src/orders/charge.workflow.ts",
  to: "apps/api/src/billing/charge.workflow.ts",
};

const orders = `import { Module } from "@nestjs/common";

import { OrdersController } from "#src/orders/orders.controller";
import { ChargeWorkflow } from "#src/orders/charge.workflow";
import { ShipWorkflow } from "#src/orders/ship.workflow";

@Module({
  controllers: [OrdersController],
  providers: [ChargeWorkflow, ShipWorkflow],
})
export class OrdersModule {}
`;
const billing = `import { Module } from "@nestjs/common";

@Module({})
export class BillingModule {}
`;
const controller = `import { Body, Controller, Inject, Post } from "@nestjs/common";

import { ChargeWorkflow } from "#src/orders/charge.workflow";
import { ShipWorkflow } from "#src/orders/ship.workflow";
import { Workflows } from "#src/workflows/workflows.module";

@Controller()
export class OrdersController {
  constructor(@Inject(Workflows) private readonly workflows: Workflows) {}

  @Post("/charge")
  async charge(@Body() body: unknown) {
    return this.workflows.run(ChargeWorkflow, body);
  }

  @Post("/ship")
  async ship(@Body() body: unknown) {
    return this.workflows.run(ShipWorkflow, body);
  }
}
`;

/** What the move does to a file that imports the moved one, before the registrations follow. */
const named = (path: string, text: string) => importsAfterMove(path, text, MOVE).text;

describe("a file moved to the folder of another module", () => {
  it("is listed by the module of its new folder, with the route that runs it", () => {
    const made = reregisterMovedFile(
      MOVE.to,
      { path: FROM, text: named(FROM, orders) },
      { path: TO, text: billing },
      [{ path: CONTROLLER, text: named(CONTROLLER, controller) }],
    );
    const files = new Map(made!.files.map((file) => [file.path, file]));

    const old = files.get(FROM)!.text;
    expect(old).toContain("providers: [ShipWorkflow]");
    expect(old).not.toContain("ChargeWorkflow");

    const now = files.get(TO)!.text;
    expect(now).toContain("providers: [ChargeWorkflow]");
    expect(now).toContain('import { ChargeWorkflow } from "#src/billing/charge.workflow";');
    expect(now).toContain("controllers: [BillingController]");

    const routes = files.get("apps/api/src/billing/billing.controller.ts")!;
    expect(routes.added).toBe(true);
    expect(routes.text).toContain('@Post("/charge")');
    expect(routes.text).toContain('import { ChargeWorkflow } from "#src/billing/charge.workflow";');
    const stays = files.get(CONTROLLER)!.text;
    expect(stays).toContain('@Post("/ship")');
    expect(stays).not.toContain("/charge");
  });

  it("changes nothing when the module that listed it does not list it", () => {
    expect(
      reregisterMovedFile(
        MOVE.to,
        { path: FROM, text: "@Module({})\nexport class OrdersModule {}\n" },
        { path: TO, text: billing },
        [],
      ),
    ).toBeUndefined();
  });

  it("takes the event it declares to the engine along with the file of the event", () => {
    const event = {
      from: "apps/api/src/orders/paid.event.ts",
      to: "apps/api/src/billing/paid.event.ts",
    };
    const text = importsAfterMove(
      FROM,
      `import { Module } from "@nestjs/common";

import { paidEvent } from "#src/orders/paid.event";
import { WorkflowsModule } from "#src/workflows/workflows.module";

@Module({
  imports: [WorkflowsModule.forFeature({ events: [paidEvent] })],
})
export class OrdersModule {}
`,
      event,
    ).text;
    const made = reregisterMovedFile(
      event.to,
      { path: FROM, text },
      { path: TO, text: billing },
      [],
    );
    const files = new Map(made!.files.map((file) => [file.path, file.text]));
    expect(files.get(FROM)).not.toContain("paidEvent");
    expect(files.get(TO)).toContain("WorkflowsModule.forFeature({ events: [paidEvent] })");
    expect(files.get(TO)).toContain('import { paidEvent } from "#src/billing/paid.event";');
  });
});
