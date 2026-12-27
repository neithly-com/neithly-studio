// The files of the example project the screens are taken from: each one a kind FilePane draws.
export const ORDERS = "apps/api/src/orders";
export const RESERVE = `${ORDERS}/workflows/reserve-stock.workflow.ts`;
export const CONFIRM = `${ORDERS}/confirm-order.workflow.ts`;
export const SORT = `${ORDERS}/workflows/sort-order.workflow.ts`;
export const REMIND = `${ORDERS}/workflows/remind-order.workflow.ts`;
export const SETTLE = `${ORDERS}/workflows/settle-order.workflow.ts`;
export const ORDERS_TABLE = "packages/db/src/tables/orders.table.ts";
export const ITEMS_TABLE = "packages/db/src/tables/order-items.table.ts";
export const DELIVERED = `${ORDERS}/events/order-delivered.event.ts`;
export const SEND_INVOICE = `${ORDERS}/functions/send-invoice.function.ts`;
export const CONTROLLER = `${ORDERS}/orders.controller.ts`;
export const PACKAGE = "package.json";

export const TABLES = `import { snakeCase, text, uuid, integer } from "drizzle-orm/pg-core";\n\n`;
export const files: Record<string, string> = {
  [RESERVE]: `import { Inject } from "@nestjs/common";
import { type Db, orderItemsTable, ordersTable } from "@repo/db";
import { emit, Step, WorkflowError } from "@repo/workflow";
import { httpRequest } from "@repo/workflow/runtime";
import { eq } from "drizzle-orm";

import { Workflow } from "#src/workflows/workflow.decorator";
import { WORKFLOW_DB } from "#src/workflows/workflows.module";

@Workflow({ slug: "reserve-stock", trigger: { type: "manual" } })
export class ReserveStockWorkflow {
  constructor(@Inject(WORKFLOW_DB) private readonly db: Db) {}

  async run(input: { order_id: string }) {
    const order = await this.order(input.order_id);
    await this.reserve(order.id);
    await this.notify(order.id);
  }

  @Step()
  async order(orderId: string) {
    const [order] = await this.db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, orderId))
      .limit(1);
    if (!order) throw new WorkflowError(404, "Order not found");
    return order;
  }

  @Step()
  async reserve(orderId: string) {
    const count = orderId.length;
    const left = count - 1;
    await this.db.update(orderItemsTable).set({ quantity: left }).where(eq(orderItemsTable.order_id, orderId));
    await emit("stock.reserved", { order_id: orderId });
    return left;
  }

  @Step()
  async notify(orderId: string) {
    const response = await httpRequest({ method: "POST", url: "https://mail.example/send" });
    return response.status;
  }
}
`,
  [CONFIRM]: `import { Inject } from "@nestjs/common";
import { type Db, ordersTable } from "@repo/db";
import { Step } from "@repo/workflow";
import { httpRequest } from "@repo/workflow/runtime";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { WORKFLOW_DB } from "#src/workflows/workflows.module";
import { SendInvoice } from "#src/orders/functions/send-invoice.function";
import { Workflow, type WorkflowRun } from "#src/workflows/workflow.decorator";

export const confirmOrderInput = z.object({ id: z.uuid(), email: z.email() });
type Input = z.output<typeof confirmOrderInput>;

@Workflow({
  slug: "confirm-order",
  name: "Confirm order",
  trigger: { type: "http" },
  route: { method: "POST", path: "/orders/:id/confirm" },
  input: confirmOrderInput,
})
export class ConfirmOrderWorkflow implements WorkflowRun<Input> {
  constructor(
    @Inject(WORKFLOW_DB) private readonly db: Db,
    @Inject(SendInvoice) private readonly sendInvoice: SendInvoice,
  ) {}

  async run(input: Input) {
    await this.reserveStock(input.id);
    await this.sendInvoice.run(input);
    await this.markInvoiced(input.id);
  }

  @Step()
  async reserveStock(orderId: string) {
    return httpRequest({
      method: "POST",
      url: "https://stock.example.com/reservations",
      body: { order: orderId },
    });
  }

  @Step({ transactional: true })
  async markInvoiced(orderId: string) {
    await this.db.update(ordersTable).set({ status: "invoiced" }).where(eq(ordersTable.id, orderId));
  }
}
`,
  [SORT]: `import { sleep, Step, Workflow, WorkflowError } from "@repo/workflow";

@Workflow({ slug: "sort-order", trigger: { type: "manual" } })
export class SortOrderWorkflow {
  async run(input: { kind: string }) {
    switch (input.kind) {
      case "express":
      case "priority":
        await this.rush(input.kind);
        break;
      case "gift":
        throw new WorkflowError(422, "No gifts");
      default:
        await sleep("1h", { key: "wait" });
    }
    await this.rush("done");
  }

  @Step()
  async rush(kind: string) {
    return kind;
  }
}
`,
  [REMIND]: `import { sleep, Step, Workflow } from "@repo/workflow";

@Workflow({ slug: "remind-order", trigger: { type: "manual" } })
export class RemindOrderWorkflow {
  async run(input: { order_id: string }) {
    let answer: unknown = null;
    while (answer === null) {
      answer = await this.remind(input.order_id);
      await sleep("1d", { key: "pause" });
    }
  }

  @Step()
  async remind(orderId: string) {
    return orderId;
  }
}
`,
  [SETTLE]: `import { Step, Workflow } from "@repo/workflow";

const RISK_REVIEW = 70;

@Workflow({ slug: "settle-order", trigger: { type: "manual" } })
export class SettleOrderWorkflow {
  async run(input: { order_id: string; score: number; tags: string[]; items: string[] }) {
    if (input.score >= RISK_REVIEW && !input.tags.includes("vip")) {
      return { order_id: input.order_id, status: "review" };
    }
    for (const item of input.items) {
      await this.reserve(item);
    }
    return { order_id: input.order_id, status: "paid" };
  }

  @Step({ onFailure: { action: "skip", value: null } })
  async reserve(item: string) {
    return { item };
  }
}
`,
  [ORDERS_TABLE]: `${TABLES}export const ordersTable = snakeCase.table("orders", {
  id: uuid().primaryKey(),
  customer_email: text().notNull(),
  total: integer().notNull(),
  status: text().notNull().default("pending"),
});
`,
  [ITEMS_TABLE]: `${TABLES}import { ordersTable } from "./orders.table";

export const orderItemsTable = snakeCase.table("order_items", {
  id: uuid().primaryKey(),
  order_id: uuid().notNull().references(() => ordersTable.id),
  quantity: integer().notNull(),
});
`,
  [DELIVERED]: `import { defineEvent } from "@repo/workflow";
import { z } from "zod";

export const orderDeliveredEvent = defineEvent("order.delivered", z.object({ order_id: z.uuid() }));
`,
  [SEND_INVOICE]: `import { Injectable } from "@nestjs/common";
import { WorkflowFunction } from "#src/workflows/workflow.decorator";

@WorkflowFunction({ slug: "send-invoice" })
@Injectable()
export class SendInvoice {
  async run(input: { id: string; email: string }) {
    return { sent: input.email };
  }
}
`,
  [CONTROLLER]: `import { Controller, Get, Param } from "@nestjs/common";
import { ApiOperation } from "@nestjs/swagger";

@Controller("orders")
export class OrdersController {
  @Get(":id")
  @ApiOperation({ summary: "Read an order" })
  async read(@Param("id") id: string) {
    return { id };
  }
}
`,
  [PACKAGE]: '{\n  "name": "boutique",\n  "private": true\n}\n',
};
