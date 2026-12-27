import "#src/styles.css";
import { useState } from "react";
import { expect, it } from "vitest";
import { render } from "vitest-browser-react";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import { BringsPane } from "#src/components/extensions/brings/brings-pane";
import { BringsView } from "#src/components/extensions/brings/brings-tab";
import { type Picked, useBringsOf } from "#src/components/extensions/what-it-brings";
import { FoldList } from "#src/components/fold-list";
import { showLanguage } from "#src/i18n/i18n";
import { emptyPreview } from "#src/test-preview";

const workflow = (
  file: string,
  label: string,
  drawn: ExtensionPreview["workflows"][number]["drawn"],
) => ({
  file,
  label,
  extension: null,
  event: "Payment received",
  schedule: null,
  added: true,
  drawn,
});

const preview: ExtensionPreview = {
  ...emptyPreview,
  workflows: [
    workflow("src/thank.workflow.ts", "Thank the customer", [
      { kind: "step", label: "Find the customer" },
      { kind: "sleep", duration: "7d" },
      { kind: "emit", event: "Customer thanked" },
    ]),
    workflow("src/reconcile.workflow.ts", "Reconcile refunds", null),
  ],
  events: [{ file: "src/payment-received.event.ts", label: "Payment received", extension: null }],
  tables: ["stripe_payments", "stripe_bare"],
  renamable: [
    {
      original: "stripe_payments",
      name: "stripe_payments",
      columns: [
        { key: "id", name: "id", type: "uuid" },
        { key: "amount", name: "amount", type: "integer" },
      ],
    },
  ],
  routes: [{ method: "POST", path: "/webhook" }],
  baseAddress: "/stripe",
  takenRoutes: [
    {
      method: "POST",
      path: "/stripe/webhook",
      project: { method: "POST", path: "/stripe/webhook", file: "src/webhook.controller.ts" },
    },
  ],
  blocks: [{ name: "Refund", category: "Payments" }],
  env: [{ name: "STRIPE_SECRET_KEY", secret: true }],
};

const pane = (pick: Picked) => render(<BringsPane preview={preview} pick={pick} />);

it("draws a workflow the reader understood, from what starts it to what it sends", async () => {
  await showLanguage("en");
  const screen = await pane({ group: "workflows", key: "/src/thank.workflow.ts" });
  await expect.element(screen.getByRole("heading", { name: "Thank the customer" })).toBeVisible();
  await expect.element(screen.getByText("Find the customer")).toBeVisible();
  await expect.element(screen.getByText("Waits 7d")).toBeVisible();
  await expect.element(screen.getByText("Customer thanked")).toBeVisible();
  await expect
    .element(screen.getByText("Preview unavailable", { exact: false }))
    .not.toBeInTheDocument();
});

it("names a workflow the reader did not understand and draws nothing", async () => {
  await showLanguage("en");
  const screen = await pane({ group: "workflows", key: "/src/reconcile.workflow.ts" });
  await expect.element(screen.getByRole("heading", { name: "Reconcile refunds" })).toBeVisible();
  await expect.element(screen.getByText("Preview unavailable", { exact: false })).toBeVisible();
  expect(screen.container.querySelector("ol")).toBeNull();
});

it("says so when the element is no longer in what the extension brings", async () => {
  await showLanguage("en");
  const screen = await pane({ group: "workflows", key: "/src/removed.workflow.ts" });
  await expect
    .element(screen.getByText("no longer in what the extension brings", { exact: false }))
    .toBeVisible();
});

it("lists the columns of a table, and says when the plan gives none", async () => {
  await showLanguage("en");
  const screen = await pane({ group: "tables", key: "stripe_payments" });
  await expect.element(screen.getByText("amount")).toBeVisible();
  await expect.element(screen.getByText("2 columns")).toBeVisible();
  const bare = await pane({ group: "tables", key: "stripe_bare" });
  await expect.element(bare.getByText("Its columns are read once", { exact: false })).toBeVisible();
});

it("says the address of a route under its base, and the route of the project that takes it", async () => {
  await showLanguage("en");
  const screen = await pane({ group: "routes", key: "POST /webhook" });
  await expect.element(screen.getByText("src/webhook.controller.ts")).toBeVisible();
  await expect.element(screen.getByText("/stripe/webhook", { exact: true }).first()).toBeVisible();
});

it("shows the event with the workflows it starts, a block with its category and a secret variable", async () => {
  await showLanguage("en");
  const event = await pane({ group: "events", key: "/src/payment-received.event.ts" });
  await expect.element(event.getByText("Thank the customer")).toBeVisible();
  const block = await pane({ group: "blocks", key: "Refund" });
  await expect.element(block.getByText("Payments", { exact: false }).first()).toBeVisible();
  const variable = await pane({ group: "env", key: "STRIPE_SECRET_KEY" });
  await expect.element(variable.getByText("secret")).toBeVisible();
});

function Harness() {
  const [picked, setPicked] = useState<Picked>({
    group: "workflows",
    key: "/src/thank.workflow.ts",
  });
  const groups = useBringsOf(undefined, { value: picked, onPick: setPicked })(preview);
  return (
    <>
      <FoldList groups={groups.filter((group) => ["workflows", "blocks"].includes(group.id))} />
      <BringsPane preview={preview} pick={picked} />
    </>
  );
}

it("changes the pane when another line of the list is chosen", async () => {
  await showLanguage("en");
  const screen = await render(<Harness />);
  await expect
    .element(screen.getByRole("button", { name: "Thank the customer" }))
    .toHaveAttribute("aria-current", "true");
  await screen.getByRole("button", { name: "Reconcile refunds" }).click();
  await expect.element(screen.getByText("Preview unavailable", { exact: false })).toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: "Reconcile refunds" }))
    .toHaveAttribute("aria-current", "true");
});

it("shows the list and the pane together, as the tab does", async () => {
  await showLanguage("fr");
  const screen = await render(
    <div className="w-[1100px] p-4">
      <BringsView preview={preview} branch="local" apps={["api"]} />
    </div>,
  );
  await expect.element(screen.getByRole("heading", { name: "Thank the customer" })).toBeVisible();
  // The list is there, with the kinds the pane shows, and says where it was read.
  await expect.element(screen.getByRole("navigation")).toBeVisible();
  await expect.element(screen.getByText("Blocs")).toBeVisible();
  await expect.element(screen.getByText("Lu sur local, dans api")).toBeVisible();
});
