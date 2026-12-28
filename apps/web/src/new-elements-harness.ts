// The repository and the API a test of « Nouvel événement », « Nouvelle fonction » and
// « Nouvelle table » runs against (V3-nouvel-element), shared by the files that test them.
import { HttpResponse, http } from "msw";
import { beforeEach, expect } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { ElementIndex, Repository } from "#src/api/generated/api.schemas";
import { linkedRepository, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

export const HEAD = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";
export const SHA = "a".repeat(40);
export const repository: Repository = {
  ...linkedRepository,
  workspace: { defaultBranch: "main", branches: [{ name: "main", head: HEAD }] },
};
export const at = { from: 0, to: 10, line: 1, endLine: 1 };
export const SOON = { timeout: 5000 };

export const MODULE = "apps/api/src/orders/orders.module.ts";
export const CONTROLLER = "apps/api/src/orders/orders.controller.ts";
export const CHECKOUT = "apps/api/src/orders/workflows/checkout.workflow.ts";
export const ORDER_PAID = "apps/api/src/orders/events/order-paid.event.ts";
export const INVOICES = "apps/api/src/billing/functions/invoices.function.ts";
export const SCHEMA = "packages/db/src/schema.ts";
export const ORDERS_TABLE = "packages/db/src/tables/orders.table.ts";
export const schemaText = `// The tables of the project, one file each in tables/, exported here for drizzle-kit.
export * from "./tables/orders.table";
// Those of the workflow engine, which share these migrations.
export * from "@repo/workflow/tables";
`;

export const files: Record<string, string> = {
  // A project with its database and its engine (ADR 0025): no dialog adds them.
  "packages/db/package.json": "{}",
  "packages/workflow/package.json": "{}",
  [MODULE]: `import { Module } from "@nestjs/common";

import { orderPaidEvent } from "#src/orders/events/order-paid.event";
import { OrdersController } from "#src/orders/orders.controller";
import { CheckoutWorkflow } from "#src/orders/workflows/checkout.workflow";
import { WorkflowsModule } from "#src/workflows/workflows.module";

@Module({
  imports: [WorkflowsModule.forFeature({ events: [orderPaidEvent] })],
  controllers: [OrdersController],
  providers: [CheckoutWorkflow],
})
export class OrdersModule {}
`,
  [CONTROLLER]: `import { Body, Controller, Inject, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import { checkoutInput, CheckoutWorkflow } from "#src/orders/workflows/checkout.workflow";
import { Workflows } from "#src/workflows/workflows.module";

@ApiTags("orders")
@Controller()
export class OrdersController {
  constructor(@Inject(Workflows) private readonly workflows: Workflows) {}

  @Post("/checkout")
  async checkout(@Body({ schema: checkoutInput }) body: z.output<typeof checkoutInput>) {
    return this.workflows.run(CheckoutWorkflow, body);
  }
}
`,
  [CHECKOUT]: `@Workflow({ slug: "checkout", trigger: { type: "http" }, route: { method: "POST", path: "/checkout" } })
export class CheckoutWorkflow {
  async run() {}
}
`,
  [SCHEMA]: schemaText,
  [ORDER_PAID]: `export const orderPaidEvent = defineEvent("order.paid", z.object({ order_id: z.uuid(), amount: z.int() }));\n`,
};

const folder = (path: string) => ({
  name: path.slice(path.lastIndexOf("/") + 1),
  path,
  type: "folder" as const,
  size: null,
});
const file = (path: string) => ({
  name: path.slice(path.lastIndexOf("/") + 1),
  path,
  type: "file" as const,
  size: files[path]?.length ?? 0,
});
const trees: Record<string, ReturnType<typeof folder | typeof file>[]> = {
  "": [folder("apps")],
  apps: [folder("apps/api")],
  "apps/api": [folder("apps/api/src")],
  "apps/api/src": [folder("apps/api/src/orders"), file("apps/api/src/app.module.ts")],
  "apps/api/src/orders": [
    folder("apps/api/src/orders/events"),
    folder("apps/api/src/orders/workflows"),
    file(CONTROLLER),
    file(MODULE),
  ],
  "apps/api/src/orders/events": [file(ORDER_PAID)],
  "apps/api/src/orders/workflows": [file(CHECKOUT)],
};

const index: ElementIndex = {
  branch: "main",
  head: HEAD,
  oldVersionColumns: [],
  permissionUses: [],
  truncated: false,
  problems: [],
  elements: [
    {
      kind: "workflow",
      path: CHECKOUT,
      at,
      slug: "checkout",
      version: 1,
      trigger: { type: "http", method: "POST", path: "/checkout" },
      emits: [],
      waits: [],
    },
    {
      kind: "event",
      path: ORDER_PAID,
      at,
      declaredAs: "orderPaidEvent",
      name: "order.paid",
      fields: ["order_id", "amount"],
    },
    {
      kind: "function",
      path: INVOICES,
      at,
      declaredAs: "Invoices",
      slug: "invoices",
      steps: [],
    },
    {
      kind: "table",
      path: ORDERS_TABLE,
      at,
      declaredAs: "ordersTable",
      name: "orders",
      // Its key: what a relation of a new table points at.
      columns: [{ name: "id", type: "uuid", at, filled: true }],
    },
    // An event of another application.
    {
      kind: "event",
      path: "apps/shipping/src/shipment-sent.event.ts",
      at,
      declaredAs: "shipmentSentEvent",
      name: "shipment.sent",
      fields: [],
    },
  ],
};

interface Saved {
  content: string | null;
  base: string;
  baseSha: string | null;
}
/** The drafts of the branch, as the API keeps them. */
export const drafts = new Map<string, Saved>();
/** The bodies of the drafts saved together. */
export const batches: { path: string; content: string; base: string; baseSha: string | null }[][] =
  [];
/** The batch is refused as the API refuses a file that is there already. */
let fileExists = false;

const draftBody = (path: string, draft: Saved) => ({
  branch: "main",
  path,
  ...draft,
  updatedAt: "2026-12-07T10:00:00.000Z",
});

export const api = mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
  http.get("*/projects/:projectId/repository/drafts", () =>
    HttpResponse.json({
      branch: "main",
      head: HEAD,
      drafts: [...drafts].map(([path, draft]) => ({
        path,
        kind: draft.content === null ? "deleted" : draft.baseSha === null ? "added" : "modified",
        base: draft.base,
        baseSha: draft.baseSha,
        updatedAt: "2026-12-07T10:00:00.000Z",
        stale: false,
        conflicted: false,
      })),
    }),
  ),
  http.get("*/projects/:projectId/repository/drafts/file", ({ request }) => {
    const path = new URL(request.url).searchParams.get("path") ?? "";
    const draft = drafts.get(path);
    return draft === undefined
      ? HttpResponse.json({ statusCode: 404, problem: "not_found" }, { status: 404 })
      : HttpResponse.json(draftBody(path, draft));
  }),
  http.put<never, Saved & { path: string }>(
    "*/projects/:projectId/repository/drafts",
    async ({ request }) => {
      const body = await request.json();
      drafts.set(body.path, body);
      return HttpResponse.json(draftBody(body.path, body));
    },
  ),
  http.put<never, { drafts: (typeof batches)[number] }>(
    "*/projects/:projectId/repository/drafts/batch",
    async ({ request }) => {
      const body = await request.json();
      batches.push(body.drafts);
      if (fileExists) {
        return HttpResponse.json(
          { statusCode: 409, problem: "file_exists", message: "It is on main already" },
          { status: 409 },
        );
      }
      for (const draft of body.drafts) drafts.set(draft.path, draft);
      return HttpResponse.json({
        drafts: body.drafts.map((draft) => draftBody(draft.path, draft)),
      });
    },
  ),
  http.post<never, { content: string }>(
    "*/projects/:projectId/repository/format",
    async ({ request }) => {
      const body = await request.json();
      return HttpResponse.json({ content: body.content });
    },
  ),
  http.get("*/projects/:projectId/repository/index", () => HttpResponse.json(index)),
  http.get("*/projects/:projectId/repository/tree", ({ request }) => {
    const path = new URL(request.url).searchParams.get("path") ?? "";
    return HttpResponse.json({ branch: "main", path, entries: trees[path] ?? [] });
  }),
  http.get("*/projects/:projectId/repository/file", ({ request }) => {
    const path = new URL(request.url).searchParams.get("path") ?? "";
    const content = files[path];
    return content === undefined
      ? HttpResponse.json({ statusCode: 404, problem: "not_found" }, { status: 404 })
      : HttpResponse.json({
          branch: "main",
          path,
          sha: SHA,
          commit: HEAD,
          size: content.length,
          encoding: "utf-8",
          content,
        });
  }),
);

beforeEach(() => {
  files[SCHEMA] = schemaText;
  drafts.clear();
  batches.length = 0;
  fileExists = false;
});

export const editor = "/projects/boutique/editor";

/** A right click on an element, in its middle, as the pointer makes it. */
export function rightClick(element: Element) {
  const box = element.getBoundingClientRect();
  element.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      button: 2,
      clientX: box.left + box.width / 2,
      clientY: box.top + box.height / 2,
    }),
  );
}

export type Screen = Awaited<ReturnType<typeof renderApp>>;

/** Opens the folders down to `orders`, then an item of its menu. */
export async function fromMenu(screen: Screen, item: string, opened = false) {
  const tree = screen.getByRole("tree");
  // `apps` is open from the start; a second opening finds the folders already open.
  if (!opened) {
    for (const name of ["api", "src"]) {
      await tree.getByRole("treeitem", { name, exact: true }).click();
    }
  }
  const orders = tree.getByRole("treeitem", { name: "orders", exact: true });
  await expect.element(orders, SOON).toBeVisible();
  rightClick(orders.element());
  await screen
    .getByRole("menu", { name: "Actions sur orders" })
    .getByRole("menuitem", { name: item })
    .click();
}
