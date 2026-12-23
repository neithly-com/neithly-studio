// The block editor after the demo apps: the list of a loop, a row that may be missing, a run that
// answers nothing, the columns of a row read, and a panel that stays put.
// The fake API and the texts it serves: fixtures.tsx.
import "../styles.css";
import { http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { rowOf } from "#src/components/organigram/add-part-menu";
import { renamedFor } from "#src/components/organigram/part-values";
import {
  AT,
  CHARGE_ORDER,
  INDEXED,
  SOON,
  formats,
  indexOf,
  open,
  served,
  worker,
} from "#src/visual-edit/fixtures";

const workflowWith = (run: string) => `import { Inject } from "@nestjs/common";
import { type Db, ordersTable } from "@repo/db";
import { Step } from "@repo/workflow";
import { eq } from "drizzle-orm";

import { WORKFLOW_DB } from "#src/workflows/workflows.module";

@Workflow({
  slug: "charge-order",
  name: "Débiter une commande",
  version: 1,
  trigger: { type: "http" },
  route: { method: "POST", path: "/charge" },
})
export class ChargeOrderWorkflow {
  constructor(@Inject(WORKFLOW_DB) private readonly db: Db) {}

  async run(input: { order_id: string }) {
${run}
  }

  @Step()
  async order(orderId: string) {
    const [row] = await this.db.select().from(ordersTable).where(eq(ordersTable.id, orderId)).limit(1);
    return row ?? null;
  }

  @Step()
  async orderList() {
    const rows = await this.db.select().from(ordersTable).limit(100);
    return rows;
  }

  @Step()
  async mark(orderId: string) {
    await this.db.update(ordersTable).set({ status: "paid" }).where(eq(ordersTable.id, orderId));
  }
}
`;

const table = (name: string) => ({
  kind: "table",
  path: `packages/db/src/tables/${name}.table.ts`,
  at: AT,
  declaredAs: `${name}Table`,
  name,
  columns: Object.entries({ id: "uuid", status: "text", total_cents: "integer" }).map(
    ([column, type]) => ({ name: column, type, at: AT }),
  ),
});

const condition = `    const order = await this.order(input.order_id);
    if (order.total_cents > 100) {
      await this.mark(input.order_id);
    }`;

describe("the block editor on rows and lists", () => {
  beforeEach(() => {
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf([...INDEXED, table("ordersArchive"), table("orders")]),
      ),
    );
  });

  it("chooses the list a loop goes over", async () => {
    served.chargeOrder = workflowWith(`    const orderList = await this.orderList();
    for (const line of []) {
      await this.mark(input.order_id);
    }`);
    const screen = await open(CHARGE_ORDER);
    await screen.getByRole("button", { name: /^Pour chaque/ }).click();
    const list = screen.getByRole("group", { name: "Liste à parcourir" });
    await list.getByRole("combobox").fill("orderList");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => formats.at(-1), SOON).toContain("for (const line of orderList)");
  });

  it("warns of a condition on a row that may be missing, and fails on it from there", async () => {
    served.chargeOrder = workflowWith(condition);
    const screen = await open(CHARGE_ORDER);
    await expect
      .element(screen.getByRole("img", { name: /order peut être absente/ }))
      .toBeVisible();
    await screen.getByRole("button", { name: /^order\.total_cents/ }).click();
    await screen.getByRole("button", { name: "Échouer sur order si absente" }).click();
    await expect.poll(() => formats.at(-1), SOON).toContain("throw new WorkflowError(404");
    await expect
      .element(screen.getByRole("img", { name: /peut être absente/ }))
      .not.toBeInTheDocument();
  });

  it("proposes the columns of a row read, under its table", async () => {
    served.chargeOrder = workflowWith(condition);
    const screen = await open(CHARGE_ORDER);
    await screen.getByRole("button", { name: /^order\.total_cents/ }).click();
    const field = screen
      .getByRole("complementary")
      .getByRole("group", { name: "Gauche" })
      .getByRole("combobox")
      .first();
    await field.fill("order.");
    await expect
      .element(screen.getByRole("group", { name: "order · ligne de orders" }))
      .toBeVisible();
    await expect.element(screen.getByRole("option", { name: /^order\.status/ })).toBeVisible();
  });

  it("says a run answers nothing, and returns its last result in a click", async () => {
    served.chargeOrder = workflowWith("    const order = await this.order(input.order_id);");
    const screen = await open(CHARGE_ORDER);
    await expect.element(screen.getByText("Fin · rien n'est renvoyé à l'appelant")).toBeVisible();
    await screen.getByRole("button", { name: "Rendre order" }).click();
    await expect.poll(() => formats.at(-1), SOON).toContain("return order;");
    await expect.element(screen.getByText("Fin · la réponse part")).toBeVisible();
  });

  it("keeps the field being filled in place when « Entrées » comes above it", async () => {
    await page.viewport(1200, 420);
    served.chargeOrder = workflowWith(`    const order = await this.order(input.order_id);
    await this.mark(order.id);`);
    const screen = await open(CHARGE_ORDER);
    await screen.getByRole("button", { name: /^mark Mettre à jour/ }).click();
    const field = screen
      .getByRole("region", { name: "Où" })
      .getByRole("group", { name: "id =", exact: true })
      .getByRole("combobox");
    await field.fill("input.order_id");
    const top = () => Math.round(field.element().getBoundingClientRect().top);
    const before = top();
    await userEvent.keyboard("{Enter}");
    await expect.element(screen.getByRole("region", { name: "Entrées" }), SOON).toBeInTheDocument();
    expect(Math.abs(top() - before)).toBeLessThanOrEqual(2);
    await page.viewport(1280, 720);
  });

  it("puts the nodes of the table typed first, before those of a table that only holds it", async () => {
    served.chargeOrder = workflowWith(condition);
    const screen = await open(CHARGE_ORDER);
    await screen.getByRole("button", { name: /mark Mettre à jour/ }).click();
    await screen.getByRole("button", { name: "Ajouter après" }).click();
    const menu = screen.getByRole("dialog", { name: "Ajouter après mark" });
    await menu.getByRole("combobox").first().fill("orders");
    const first = () => menu.getByRole("option").elements()[0]?.textContent ?? "";
    await expect.poll(first).toContain("orders");
    expect(first()).not.toContain("ordersArchive");
  });
});

describe("the table of a step", () => {
  beforeEach(() => {
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf([...INDEXED, table("ordersArchive"), table("orders")]),
      ),
    );
  });

  it("renames a step named after its table with the new table, not one named otherwise", async () => {
    served.chargeOrder = workflowWith(condition);
    const screen = await open(CHARGE_ORDER);
    await screen.getByRole("button", { name: /^order Lire une ligne/ }).click();
    const table = screen.getByRole("combobox", { name: "Table" });
    await table.fill("ordersArchive");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => formats.at(-1), SOON).toContain("this.ordersArchive(");
    expect(formats.at(-1)).toContain("from(ordersArchiveTable)");
  });
});

it.each([
  ["orders", "order"],
  ["order_lines", "orderLine"],
  ["categories", "category"],
  ["movies", "movie"],
  ["series", "series"],
  ["caches", "cache"],
  ["matches", "match"],
  ["statuses", "status"],
])("calls one row of %s %s", (table, name) => {
  expect(rowOf(table)).toBe(name);
});

it("renames a read or a list with its table only when its name came from the old one", () => {
  const read = { operation: "read" } as Parameters<typeof renamedFor>[0];
  const list = { operation: "list" } as Parameters<typeof renamedFor>[0];
  expect(renamedFor(read, "order", "orders", "carts")).toEqual({ rename: "cart" });
  expect(renamedFor(read, "order2", "orders", "carts")).toEqual({ rename: "cart" });
  expect(renamedFor(list, "orderList", "orders", "carts")).toEqual({ rename: "cartList" });
  expect(renamedFor(read, "firstOrder", "orders", "carts")).toEqual({});
  expect(renamedFor(list, "order", "orders", "carts")).toEqual({});
  expect(renamedFor({ operation: "insert" } as typeof read, "order", "orders", "carts")).toEqual(
    {},
  );
});
