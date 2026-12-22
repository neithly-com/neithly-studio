// The parts of a workflow as a reader sees them (ADR 0066): what each holds, and no button that
// writes, greyed or not. A developer opens the same ones first, for the names of those buttons.
// The fake API and the texts it serves: fixtures.tsx.
import "../styles.css";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { type Locator, page } from "vitest/browser";

import { signedIn } from "#src/test-fixtures";
import {
  AT,
  CHARGE_ORDER,
  INDEXED,
  indexOf,
  open,
  served,
  worker,
} from "#src/visual-edit/fixtures";

const CODE = `import { Inject } from "@nestjs/common";
import { type Db, ordersTable } from "@repo/db";
import { Step } from "@repo/workflow";
import { eq } from "drizzle-orm";

import { WORKFLOW_DB } from "#src/workflows/workflows.module";

@Workflow({ slug: "charge-order", trigger: { type: "manual" } })
export class ChargeOrderWorkflow {
  constructor(@Inject(WORKFLOW_DB) private readonly db: Db) {}

  async run(input: { order_id: string; kind: string }) {
    const order = await this.order(input.order_id);
    switch (input.kind) {
      case "paid": {
        break;
      }
      default: {
        await this.order(order.id);
      }
    }
  }

  @Step({ attempts: 3 })
  async order(orderId: string) {
    const [orderRow] = await this.db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, orderId))
      .limit(1);
    return orderRow;
  }
}
`;
const ORDERS = {
  kind: "table",
  path: "packages/db/src/tables/orders.table.ts",
  at: AT,
  declaredAs: "ordersTable",
  name: "orders",
  columns: Object.entries({ id: "uuid", status: "text" }).map(([name, type]) => ({
    name,
    type,
    at: AT,
  })),
};

const as = (role: "developer" | "reader") =>
  worker.use(
    http.get("*/session", () =>
      HttpResponse.json({ ...signedIn, account: { ...signedIn.account, role } }),
    ),
  );

/** The greyed buttons, those of a choice aside: it is a field, which keeps its value. */
const greyed = (place: Locator) =>
  place
    .getByRole("button")
    .elements()
    .filter(
      (button) =>
        button.matches(":disabled, [aria-disabled=true]") && !button.hasAttribute("aria-pressed"),
    )
    .map((button) => button.getAttribute("aria-label") ?? button.textContent);

beforeEach(async () => {
  await page.viewport(1440, 900);
  served.chargeOrder = CODE;
  worker.use(
    http.get("*/projects/:projectId/repository/index", () => indexOf([...INDEXED, ORDERS])),
  );
});

/** Each place of a workflow: how it opens, what it holds, and its buttons that write. */
const places = [
  {
    name: "a read of the database",
    open: (screen: Locator) =>
      screen.getByRole("button", { name: /^order Lire une ligne/ }).first(),
    holds: (screen: Locator) => screen.getByRole("complementary").getByText("Champs gardés"),
    writes: [
      "Un essai de moins",
      "Un essai de plus",
      "Ajouter une colonne calculée",
      "Tout",
      "Aucun",
      "Retirer status",
    ],
  },
  {
    name: "a switch",
    open: (screen: Locator) => screen.getByRole("button", { name: /input\.kind/ }).first(),
    holds: (screen: Locator) =>
      screen.getByRole("complementary").getByRole("textbox", { name: "Cas 1" }),
    writes: ["Retirer le cas 1"],
  },
  {
    name: "its documentation",
    open: (screen: Locator) => screen.getByRole("tab", { name: "Documentation" }),
    holds: (screen: Locator) => screen.getByRole("textbox", { name: "Source" }),
    writes: ["Gras", "Italique"],
  },
];

describe("the parts of a workflow, for a reader", () => {
  it.each(places)("a developer changes $name", async ({ open: at, holds, writes }) => {
    as("developer");
    const screen = await open(CHARGE_ORDER);
    await at(screen.locator).click();
    await expect.element(holds(screen.locator)).toBeVisible();
    for (const name of writes) {
      await expect.element(screen.getByRole("button", { name, exact: true })).toBeInTheDocument();
    }
  });

  it.each(places)("a reader reads $name", async ({ open: at, holds, writes }) => {
    as("reader");
    const screen = await open(CHARGE_ORDER);
    await at(screen.locator).click();
    await expect.element(holds(screen.locator)).toBeVisible();
    for (const name of writes) {
      expect(screen.getByRole("button", { name, exact: true }).elements()).toEqual([]);
    }
    expect(greyed(screen.locator)).toEqual([]);
  });
});
