// The pile of a workflow in the editor (ADR 0019, F-pile), read only: each part one under the other
// as its code reads, its blocks folded on demand, a click on a row opens its drawer.
import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { type Locator, page, userEvent } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { Repository } from "#src/api/generated/api.schemas";
import { getPreferences, setPreferences } from "#src/lib/preferences";
import { linkedRepository, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const HEAD = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";
const repository: Repository = {
  ...linkedRepository,
  workspace: { defaultBranch: "main", branches: [{ name: "main", head: HEAD }] },
};

const SHIP_ORDER = "apps/api/src/orders/workflows/ship-order.workflow.ts";
const EVENT = "apps/api/src/orders/events/order-created.event.ts";
const CLOSE_ORDER = "apps/api/src/orders/workflows/close-order.workflow.ts";
/** Expressions the schemas read (P10 A): a condition, a loop, values given back or gone on with. */
const SETTLE = "apps/api/src/orders/workflows/settle-order.workflow.ts";
/** Constants a condition names (P12 A): declared in the file, imported, or computed. */
const HOLD = "apps/api/src/orders/workflows/hold-order.workflow.ts";
const LIMITS = "apps/api/src/orders/limits.ts";
/** Steps that do several things (P11 C): a read and its check, code, an update, an emission. */
const RESERVE = "apps/api/src/orders/workflows/reserve-stock.workflow.ts";
/** Loops that repeat while a condition holds, a group in one (J36). */
const BILL = "apps/api/src/factures/workflows/facturer.workflow.ts";
const files: Record<string, string> = {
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
  [HOLD]: `import { Workflow } from "@repo/workflow";

import { MINIMUM } from "#src/orders/limits";

/** The risk score over which a person checks the payment. */
const RISK_REVIEW = 70;
const DAY = 24 * 3600;

@Workflow({ slug: "hold-order", trigger: { type: "manual" } })
export class HoldOrderWorkflow {
  async run(input: { score: number; count: number; waited: number }) {
    if (input.score >= RISK_REVIEW) {
      return "review";
    }
    if (input.count < MINIMUM) {
      return "wait";
    }
    if (input.waited > DAY) {
      return "late";
    }
    return "paid";
  }
}
`,
  [LIMITS]: `// Under it, the order waits.
export const MINIMUM = 5;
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
  [BILL]: `import { group, sleep, Step, waitFor, Workflow } from "@repo/workflow";

const RELANCES = 2;

@Workflow({ slug: "facturer", trigger: { type: "manual" } })
export class FacturerWorkflow {
  async run(input: { chantier_id: string }) {
    let validation: unknown = null;
    try {
      for (let tour = 1; validation === null && tour <= RELANCES; tour++) {
        validation = await group(\`relance[\${tour}]\`, async () => {
          await this.relancer(input.chantier_id);
          return waitFor("facture.validee", { key: "validee", timeout: "2m" });
        });
      }
      while (validation === null) {
        await sleep("1m", { key: "pause" });
      }
    } catch {
      return null;
    }
  }

  @Step()
  async relancer(id: string) {
    return id;
  }
}
`,
  [CLOSE_ORDER]: `import { Workflow } from "@repo/workflow";

@Workflow({ slug: "close-order", trigger: { type: "manual" } })
export class CloseOrderWorkflow {
  async run(input: { order_id: string }) {
    return { order_id: input.order_id, closed: true };
  }
}
`,
  [SHIP_ORDER]: `import { emit, group, rollback, sleep, Step } from "@repo/workflow";
import { httpRequest } from "@repo/workflow/runtime";

import { orderCreatedEvent } from "#src/orders/events/order-created.event";

@Workflow({ slug: "ship-order", trigger: { type: "event", event: orderCreatedEvent.name } })
export class ShipOrderWorkflow {
  async run(input: { order_id: string }) {
    await group("shipping", async () => {
      try {
        await this.label();
        await sleep("1h", { key: "cool_down" });
      } catch {
        await rollback();
        await emit("shipping.failed", { order_id: input.order_id });
      } finally {
        await this.report();
      }
    });
    if (input.order_id === "") {
      throw new WorkflowError(400, "No order");
    }
  }

  @Step({ attempts: 3, undo: "cancelLabel" })
  async label() {
    return httpRequest({ method: "POST", url: "https://carrier.example/labels" });
  }

  @Step()
  async cancelLabel() {
    return httpRequest({ method: "DELETE", url: "https://carrier.example/labels/1" });
  }

  @Step()
  async report() {
    return { done: true };
  }
}
`,
  [EVENT]: `export const orderCreatedEvent = defineEvent("order.created", z.object({ order_id: z.uuid() }));\n`,
};

/** A table as the index of the branch knows it: the name its file declares, its columns. */
const tableOf = (declaredAs: string, name: string, columns: string[]) => {
  const at = { from: 0, to: 10, line: 1, endLine: 1 };
  return {
    kind: "table",
    path: `packages/db/src/tables/${name}.table.ts`,
    at,
    declaredAs,
    name,
    columns: columns.map((column) => ({ name: column, type: "text", at })),
  };
};

mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
  http.get("*/projects/:projectId/repository/drafts", () =>
    HttpResponse.json({ branch: "main", head: HEAD, drafts: [] }),
  ),
  http.put("*/projects/:projectId/repository/drafts", async ({ request }) => {
    const body = (await request.json()) as { path: string; content: string | null };
    return HttpResponse.json({
      branch: "main",
      path: body.path,
      content: body.content,
      base: HEAD,
      baseSha: "a".repeat(40),
      updatedAt: "2026-11-24T10:00:00.000Z",
    });
  }),
  http.get("*/projects/:projectId/repository/index", () =>
    HttpResponse.json({
      branch: "main",
      head: HEAD,
      truncated: false,
      problems: [],
      elements: [
        {
          kind: "workflow",
          path: SHIP_ORDER,
          at: { from: 0, to: 10, line: 6, endLine: 39 },
          declaredAs: "ShipOrderWorkflow",
          slug: "ship-order",
          version: 1,
          trigger: { type: "event", event: "order.created" },
          emits: ["shipping.failed"],
          waits: [],
        },
        {
          kind: "event",
          path: EVENT,
          at: { from: 0, to: 10, line: 1, endLine: 1 },
          declaredAs: "orderCreatedEvent",
          name: "order.created",
          fields: ["order_id"],
        },
        // The tables the steps of reserve-stock read and write, by their names.
        tableOf("ordersTable", "orders", ["id", "status"]),
        tableOf("orderItemsTable", "order_items", ["order_id", "quantity"]),
      ],
    }),
  ),
  http.get("*/projects/:projectId/repository/tree", ({ request }) =>
    HttpResponse.json({
      branch: "main",
      path: new URL(request.url).searchParams.get("path") ?? "",
      entries: [],
    }),
  ),
  http.get("*/projects/:projectId/repository/file", ({ request }) => {
    const path = new URL(request.url).searchParams.get("path")!;
    const content = files[path]!;
    return HttpResponse.json({
      branch: "main",
      path,
      sha: "a".repeat(40),
      commit: HEAD,
      size: content.length,
      encoding: "utf-8",
      content,
    });
  }),
);

/** The editor at a file, with the preferences set before: as a reload reads them. */
const open = (path: string) =>
  renderApp(`/projects/boutique/editor?path=${path}`, { keepPreferences: true });

describe("the pile of a workflow", () => {
  it("reads from its trigger to its end, each part under the block it is in", async () => {
    setPreferences({ editorView: "pile" });
    const screen = await open(SHIP_ORDER);
    const pile = screen.getByRole("list", { name: "Pile de ship-order" });

    await expect.element(pile).toBeVisible();
    // The trigger and the fields of its event, which the index of the branch knows.
    const trigger = pile.getByRole("listitem").first();
    await expect
      .poll(() => trigger.element().textContent)
      .toMatch(/^Quand order\.created est émis\s*entrée order_id\s*Déclencheur$/);
    await expect
      .element(pile.getByRole("button", { name: /^shipping Groupe 3 étapes$/ }))
      .toBeVisible();
    await expect.element(pile.getByRole("button", { name: /^Essayer 2 étapes$/ })).toBeVisible();
    await expect
      .element(
        pile.getByRole("button", {
          name: /^label Appel HTTP POST https:\/\/carrier\.example\/labels · 3 essais$/,
        }),
      )
      .toBeVisible();
    await expect.element(pile.getByRole("button", { name: /^cool_down Dormir 1h$/ })).toBeVisible();
    // « En cas d'échec » and « Toujours », each with its parts; rollback says what it undoes.
    const caught = pile.getByRole("group", { name: "En cas d'échec" });
    await expect
      .element(
        caught.getByRole("button", { name: /^Défaire ce bloc défait les étapes de shipping$/ }),
      )
      .toBeVisible();
    await expect
      .element(caught.getByRole("button", { name: /^Émettre shipping\.failed$/ }))
      .toBeVisible();
    await expect
      .element(
        pile
          .getByRole("group", { name: "Toujours" })
          .getByRole("button", { name: /^report Étape de code$/ }),
      )
      .toBeVisible();
    // A Si: its condition in words, the branch it lacks, the first row of the other.
    await expect
      .element(pile.getByRole("button", { name: /^input\.order_id est vide Si$/ }))
      .toBeVisible();
    await expect
      .element(pile.getByRole("button", { name: /^Alors Échouer 400 « No order »$/ }))
      .toBeVisible();
    await expect
      .element(pile.getByText(/^Fin · pas de réponse \(lancé par un événement\)/))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Pile", exact: true }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("folds a block with its chevron, and unfolds the Pour défaire of a step", async () => {
    setPreferences({ editorView: "pile" });
    const screen = await open(SHIP_ORDER);
    const pile = screen.getByRole("list", { name: "Pile de ship-order" });
    const label = pile.getByRole("button", { name: /^label Appel HTTP/ });
    await expect.element(label).toBeVisible();

    await pile.getByRole("button", { name: "Replier shipping" }).click();
    await expect.element(label).not.toBeInTheDocument();
    await expect
      .element(pile.getByRole("button", { name: "Déplier shipping" }))
      .toHaveAttribute("aria-expanded", "false");
    await pile.getByRole("button", { name: "Déplier shipping" }).click();
    await expect.element(label).toBeVisible();

    // What undoes a step is folded under it until it is asked for.
    const undo = pile.getByRole("button", { name: "Déplier Pour défaire : cancelLabel" });
    await expect.element(undo).toHaveAttribute("aria-expanded", "false");
    expect(pile.getByRole("button", { name: /^cancelLabel Appel HTTP/ }).query()).toBeNull();
    await undo.click();
    await expect
      .element(
        pile.getByRole("button", {
          name: /^cancelLabel Appel HTTP DELETE https:\/\/carrier\.example\/labels\/1$/,
        }),
      )
      .toBeVisible();
  });

  it("opens the drawer of a row, closes it with Échap, and goes to its line in the code", async () => {
    setPreferences({ editorView: "pile" });
    const screen = await open(SHIP_ORDER);
    await screen.getByRole("button", { name: /^cool_down Dormir/ }).click();

    const drawer = screen.getByRole("complementary", { name: "cool_down · Dormir" });
    await expect.element(drawer.getByText("shipping.cool_down")).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: /^cool_down Dormir/ }))
      .toHaveAttribute("aria-pressed", "true");
    await userEvent.keyboard("{Escape}");
    await expect.element(drawer).not.toBeInTheDocument();

    await screen.getByRole("button", { name: /^cool_down Dormir/ }).click();
    await screen.getByRole("button", { name: "Voir dans le code" }).click();
    await expect
      .element(screen.getByRole("list", { name: "Pile de ship-order" }))
      .not.toBeInTheDocument();
    await expect.element(screen.getByText("Ln 12, Col 1")).toBeVisible();
    expect(getPreferences().editorView).toBe("code");
  });

  it("says where a part is in the code and the way there on one line", async () => {
    setPreferences({ editorView: "pile" });
    const screen = await open(SHIP_ORDER);
    await screen.getByRole("button", { name: /^cool_down Dormir/ }).click();
    const drawer = screen.getByRole("complementary", { name: "cool_down · Dormir" });
    const where = drawer.getByText("ligne 12", { exact: true });
    await expect.element(where).toBeVisible();
    const line = where.element().getBoundingClientRect();
    const button = drawer
      .getByRole("button", { name: "Voir dans le code" })
      .element()
      .getBoundingClientRect();
    // Beside it, not a button alone under the list.
    expect(button.left).toBeGreaterThan(line.right);
    expect(Math.abs(button.top + button.height / 2 - (line.top + line.height / 2))).toBeLessThan(4);
  });

  it("carries the value of a simple constant in its pill, its comment and its line on hover", async () => {
    setPreferences({ editorView: "pile" });
    const screen = await open(HOLD);
    const pile = screen.getByRole("list", { name: "Pile de hold-order" });

    // Declared in the file: its value in grey, its comment and its line in the tooltip.
    const declared = pile.getByRole("button", { name: /^input\.score ≥ RISK_REVIEW = 70 Si/ });
    await expect.element(declared).toBeVisible();
    const risk = declared.element().querySelectorAll("code")[1]!;
    expect(risk.title).toBe("");
    await page.elementLocator(risk).hover();
    await expect
      .element(
        page.getByText(
          "The risk score over which a person checks the payment. · hold-order.workflow.ts, ligne 6",
          { exact: true },
        ),
        { timeout: 3000 },
      )
      .toBeVisible();
    const value = risk.lastElementChild!;
    expect(value.textContent).toBe(" = 70");
    // Against the pill's own colour: its name's tokens wait for the highlighter.
    expect(getComputedStyle(value).color).not.toBe(getComputedStyle(risk).color);
    // Imported from a file of the project, read from the branch.
    const imported = pile.getByRole("button", { name: /^input\.count < MINIMUM = 5 Si/ });
    await expect.element(imported).toBeVisible();
    await page.elementLocator(imported.element().querySelectorAll("code")[1]!).hover();
    await expect
      .element(page.getByText("Under it, the order waits. · limits.ts, ligne 2", { exact: true }), {
        timeout: 3000,
      })
      .toBeVisible();
    // A computed value is no simple constant: its name alone.
    await expect
      .element(pile.getByRole("button", { name: /^input\.waited > DAY Si/ }))
      .toBeVisible();
  });

  it("goes to the declaration of a constant from a click on its pill, in its file or the one it comes from", async () => {
    setPreferences({ editorView: "pile" });
    const screen = await open(HOLD);
    const pile = screen.getByRole("list", { name: "Pile de hold-order" });
    const declared = pile.getByRole("button", { name: /^input\.score ≥ RISK_REVIEW = 70 Si/ });
    await expect.element(declared).toBeVisible();

    await userEvent.click(declared.element().querySelectorAll("code")[1]!);
    await expect.element(screen.getByText("Ln 6, Col 7")).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Code", exact: true }))
      .toHaveAttribute("aria-pressed", "true");

    // Imported: its file opens at its line.
    await screen.getByRole("button", { name: "Pile", exact: true }).click();
    const imported = pile.getByRole("button", { name: /^input\.count < MINIMUM = 5 Si/ });
    await expect.element(imported).toBeVisible();
    await userEvent.click(imported.element().querySelectorAll("code")[1]!);
    await expect.element(screen.getByText("Ln 2, Col 14")).toBeVisible();
    await expect.element(screen.getByRole("heading", { name: /limits\.ts/ })).toBeVisible();
  });

  it("ends a workflow started by hand without saying an event started it", async () => {
    setPreferences({ editorView: "pile" });
    const screen = await open(CLOSE_ORDER);
    const end = screen.getByText(/^Fin · pas de réponse/);
    await expect.element(end).toHaveTextContent("Fin · pas de réponse (lancé à la main)");
    await expect.element(end).not.toHaveAttribute("title");
    await end.hover();
    await expect
      .element(
        page.getByText("Lancé à la main : ce qu'il rend se lit dans son run.", { exact: true }),
        {
          timeout: 3000,
        },
      )
      .toBeVisible();
  });

  it("shows what a workflow gives back as a form, field by field (R35)", async () => {
    setPreferences({ editorView: "pile" });
    const screen = await open(CLOSE_ORDER);
    await screen.getByRole("button", { name: /^Rendre/ }).click();
    const drawer = screen.getByRole("complementary", { name: "Rendre · Rendre" });
    await expect.element(drawer).toBeVisible();
    // Fields to choose from, not a copy of the code to read: each entry of what it gives back
    // has its own value, a reference to a name of the workflow or a fixed value.
    const given = drawer.getByRole("region", { name: "Rendu" });
    await expect.element(given).toBeVisible();
    await expect
      .element(given.getByRole("group", { name: "order_id", exact: true }).getByRole("combobox"))
      .toHaveValue("input.order_id");
    await expect.element(given.getByRole("group", { name: "closed", exact: true })).toBeVisible();
    expect(drawer.element().querySelector("dd pre code")).toBeNull();
  });

  it("reads the operators of a condition as signs and words, its names and values as pills of code", async () => {
    setPreferences({ editorView: "pile" });
    const screen = await open(SETTLE);
    const pile = screen.getByRole("list", { name: "Pile de settle-order" });
    const pills = (row: { element: () => Element }) =>
      [...row.element().querySelectorAll("code")].map((code) => code.textContent);

    // `>=` is ≥, `&&` et, `!….includes(…)` ne contient pas: P10 A.
    const condition = pile.getByRole("button", {
      name: /^input\.score ≥ RISK_REVIEW = 70 et input\.tags ne contient pas "vip" Si$/,
    });
    await expect.element(condition).toBeVisible();
    expect(pills(condition)).toEqual(["input.score", "RISK_REVIEW = 70", "input.tags", '"vip"']);
    // A pill stands out of its row, in the colours of the editor once they are loaded.
    const vip = condition.element().querySelectorAll("code")[3]!;
    expect(getComputedStyle(vip).backgroundColor).not.toBe(
      getComputedStyle(condition.element()).backgroundColor,
    );
    await expect
      .poll(() => vip.querySelector("span[style]")?.getAttribute("style"), { timeout: 5000 })
      .toContain("var(--code-string)");

    // What a loop goes over, what is given back, what a step goes on with: each one pill.
    const loop = pile.getByRole("button", { name: /^Pour chaque élément de input\.items/ });
    await expect.element(loop).toBeVisible();
    expect(pills(loop)).toEqual(["input.items"]);
    const review = pile.getByRole("button", {
      name: /^Alors Rendre \{ order_id: input\.order_id, status: "review" \}$/,
    });
    await expect.element(review).toBeVisible();
    expect(pills(review)).toEqual(['{ order_id: input.order_id, status: "review" }']);
    const paid = pile.getByRole("button", {
      name: /^Rendre \{ order_id: input\.order_id, status: "paid" \}$/,
    });
    await expect.element(paid).toBeVisible();
    expect(pills(paid)).toEqual(['{ order_id: input.order_id, status: "paid" }']);
    const step = pile.getByRole("button", {
      name: /^reserve Étape de code si l'étape échoue, continuer avec null$/,
    });
    await expect.element(step).toBeVisible();
    expect(pills(step)).toEqual(["null"]);
  });

  // The reminders of « Facturer un chantier » were one block of code, and « Essayer » said « 1
  // étape » (test of 2026-12-13, J36).
  it("shows the steps of a loop that repeats while a condition holds, under its condition (J36)", async () => {
    setPreferences({ editorView: "pile" });
    const screen = await open(BILL);
    const pile = screen.getByRole("list", { name: "Pile de facturer" });

    await expect.element(pile.getByRole("button", { name: /^Essayer 3 étapes$/ })).toBeVisible();
    const reminders = pile.getByRole("button", {
      name: /^Répéter tant que validation est vide et tour ≤ RELANCES = 2$/,
    });
    await expect.element(reminders).toBeVisible();
    await expect
      .element(pile.getByRole("button", { name: /^relance\[\*\] Groupe 2 étapes$/ }))
      .toBeVisible();
    await expect.element(pile.getByRole("button", { name: /^relancer / })).toBeVisible();
    await expect.element(pile.getByRole("button", { name: /^validee / })).toBeVisible();
    await expect
      .element(
        pile.getByRole("button", {
          // Nothing in it changes `validation`: it says so (G25).
          name: /^Répéter tant que validation est vide Avertissement : Rien dans la boucle ne change la condition.*10 000 étapes\.$/,
        }),
      )
      .toBeVisible();
    await expect.element(pile.getByRole("button", { name: /^pause / })).toBeVisible();
    // On its words, not its pills: a click on a pill goes to the constant it names.
    (reminders.element() as HTMLElement).click();
    const drawer = screen.getByRole("complementary", { name: "Répéter · Répéter" });
    await expect.element(drawer.getByText("Répéter tant que")).toBeVisible();
    await expect
      .element(drawer.getByText("validation === null && tour <= RELANCES", { exact: true }))
      .toBeVisible();
    // No block of code stands for a loop any more: the one left declares `validation`.
    await expect.element(pile.getByRole("button", { name: /^Code.*let validation/ })).toBeVisible();
    await expect
      .element(pile.getByRole("button", { name: /^Code.*(for|while) \(/ }))
      .not.toBeInTheDocument();
  });

  it("is one click away from the flowchart, the view a workflow opens in when none was chosen, each view named beside its icon", async () => {
    // A first visit: the preferences at their defaults.
    const screen = await renderApp(`/projects/boutique/editor?path=${SHIP_ORDER}`);
    await expect
      .element(screen.getByRole("group", { name: "Organigramme de ship-order" }))
      .toBeVisible();
    const views = screen.getByRole("group", { name: "Vue du workflow" });
    await expect
      .element(views.getByRole("button", { name: "Organigramme", exact: true }))
      .toHaveAttribute("aria-pressed", "true");
    // An icon each, which is not read: the names stay what the buttons are called.
    expect(views.element().querySelectorAll("button > svg[aria-hidden='true']")).toHaveLength(3);
    expect(getPreferences().editorView).toBe("organigram");

    await views.getByRole("button", { name: "Pile", exact: true }).click();
    await expect.element(screen.getByRole("list", { name: "Pile de ship-order" })).toBeVisible();
    expect(getPreferences().editorView).toBe("pile");
  });

  it("is the view chosen last, kept from the code", async () => {
    setPreferences({ editorView: "code" });
    const screen = await open(SHIP_ORDER);
    await expect.element(screen.getByText("Ln 1, Col 1")).toBeVisible();

    await screen.getByRole("button", { name: "Pile", exact: true }).click();
    await expect.element(screen.getByRole("list", { name: "Pile de ship-order" })).toBeVisible();
    expect(getPreferences().editorView).toBe("pile");
  });
});

describe("the actions of a step", () => {
  /** Whether each row of « Ses actions » is the one chosen. */
  const marks = (drawer: Locator) =>
    drawer
      .getByRole("region", { name: "Ses actions" })
      .getByRole("listitem")
      .elements()
      .map((item) => item.getAttribute("aria-current") === "true");

  it("draws what a step does under its row, in the order of its code, a query's check a row of its own", async () => {
    setPreferences({ editorView: "pile" });
    const screen = await open(RESERVE);
    const pile = screen.getByRole("list", { name: "Pile de reserve-stock" });
    // The step keeps its key and its type: one query, then its check and what it gives back.
    const step = pile.getByRole("button", {
      name: "order Lire une ligne orders · où id = orderId",
      exact: true,
    });
    await expect.element(step).toBeVisible();
    const rows = [
      "Lire orders · où id = orderId",
      "Si absent Échouer 404 « Order not found »",
      "Rendre order",
    ].map((name) => pile.getByRole("button", { name, exact: true }));
    for (const row of rows) await expect.element(row).toBeVisible();
    const boxes = rows.map((row) => row.element().getBoundingClientRect());
    expect(boxes.map((box) => box.top)).toEqual(
      boxes.map((box) => box.top).toSorted((a, b) => a - b),
    );
    // Under the step, one level in.
    expect(boxes[0]!.left).toBeGreaterThan(step.element().getBoundingClientRect().left);

    // An HTTP call among other things: a step of code, which says how many it does.
    await expect
      .element(pile.getByRole("button", { name: "notify Étape de code 2 actions", exact: true }))
      .toBeVisible();
    for (const name of ["Appel HTTP POST https://mail.example/send", "Rendre response.status"]) {
      await expect.element(pile.getByRole("button", { name, exact: true })).toBeVisible();
    }
  });

  it("folds a step of more than three actions, a line summing them up, and opens it from that line", async () => {
    setPreferences({ editorView: "pile" });
    const screen = await open(RESERVE);
    const pile = screen.getByRole("list", { name: "Pile de reserve-stock" });
    await expect
      .element(
        pile.getByRole("button", { name: /^reserve Étape de code 4 actions( Avertissement.*)?$/ }),
      )
      .toBeVisible();
    // Three are shown whole; four are folded.
    await expect
      .element(pile.getByRole("button", { name: "Replier order", exact: true }))
      .toHaveAttribute("aria-expanded", "true");
    await expect
      .element(pile.getByRole("button", { name: "Déplier reserve", exact: true }))
      .toHaveAttribute("aria-expanded", "false");
    const summary = pile.getByRole("button", {
      name: "Code · Mettre à jour order_items · Émettre stock.reserved · +1",
      exact: true,
    });
    await expect.element(summary).toBeVisible();
    const emits = pile.getByRole("button", { name: "Émettre stock.reserved", exact: true });
    expect(emits.query()).toBeNull();

    await summary.click();
    for (const name of [
      "Code lignes 33–34",
      "Mettre à jour order_items · où order_id = orderId",
      "Émettre stock.reserved",
      "Rendre left",
    ]) {
      await expect.element(pile.getByRole("button", { name, exact: true })).toBeVisible();
    }
    await expect.element(summary).not.toBeInTheDocument();
    // Its chevron folds it again.
    await pile.getByRole("button", { name: "Replier reserve", exact: true }).click();
    await expect.element(summary).toBeVisible();
    await expect.element(emits).not.toBeInTheDocument();
  });

  it("opens the drawer of the step on an action chosen from its row, and goes to its lines", async () => {
    setPreferences({ editorView: "pile" });
    const screen = await open(RESERVE);
    const pile = screen.getByRole("list", { name: "Pile de reserve-stock" });
    const step = pile.getByRole("button", { name: /^order Lire une ligne/ });
    const check = pile.getByRole("button", {
      name: "Si absent Échouer 404 « Order not found »",
      exact: true,
    });
    await check.click();
    const drawer = screen.getByRole("complementary", { name: "order · Lire une ligne" });
    // Its actions in the drawer, the one chosen marked; the step is chosen with it.
    await expect.poll(() => marks(drawer)).toEqual([false, true, false]);
    await expect.element(check).toHaveAttribute("aria-pressed", "true");
    await expect.element(step).toHaveAttribute("aria-pressed", "true");

    // Another of its actions: the same drawer, on it.
    const opened = drawer.element();
    await pile.getByRole("button", { name: "Rendre order", exact: true }).click();
    await expect.poll(() => marks(drawer)).toEqual([false, false, true]);
    expect(drawer.element()).toBe(opened);
    await expect.element(check).toHaveAttribute("aria-pressed", "false");

    // The step's own row chooses the step alone; the row of the action chosen takes it off.
    await step.click();
    await expect.poll(() => marks(drawer)).toEqual([false, false, false]);
    expect(drawer.element()).toBe(opened);
    await check.click();
    await expect.poll(() => marks(drawer)).toEqual([false, true, false]);
    await check.click();
    await expect.element(drawer).not.toBeInTheDocument();

    // Each action goes to its own lines in the code.
    await check.click();
    await drawer.getByRole("button", { name: "ligne 27", exact: true }).click();
    await expect.element(screen.getByText("Ln 27, Col 1")).toBeVisible();
  });

  it("shows the lines of a block of code in colour, under the pointer and in the drawer", async () => {
    setPreferences({ editorView: "pile" });
    const screen = await open(RESERVE);
    const pile = screen.getByRole("list", { name: "Pile de reserve-stock" });
    await pile.getByRole("button", { name: /^Code · Mettre à jour/ }).click();
    const code = pile.getByRole("button", { name: "Code lignes 33–34", exact: true });
    // Moved left as the code view shows them.
    const LINES = "const count = orderId.length;\nconst left = count - 1;";
    const shown = () =>
      [...document.querySelectorAll("code")].find((element) => element.textContent === LINES);
    await expect.element(code).toBeVisible();
    expect(shown()).toBeUndefined();

    await userEvent.hover(code);
    await expect
      .poll(() => shown()?.querySelectorAll("span[style]").length ?? 0, { timeout: 5000 })
      .toBeGreaterThanOrEqual(3);
    // Gone once the pointer leaves it.
    await userEvent.hover(pile.getByRole("button", { name: "Rendre left", exact: true }));
    await expect.poll(shown, { timeout: 3000 }).toBeUndefined();

    await code.click();
    const drawer = screen.getByRole("complementary", { name: "reserve · Étape de code" });
    await expect
      .poll(() => drawer.element().querySelector("li[aria-current] code")?.textContent)
      .toBe(LINES);
  });
});

describe("the code view of a workflow", () => {
  it("is code alone: no mark on its parts, beside the numbers and the folds of its lines", async () => {
    setPreferences({ editorView: "code" });
    const screen = await open(SHIP_ORDER);
    await expect.element(screen.getByText("Ln 1, Col 1")).toBeVisible();

    const gutters = [...document.querySelectorAll(".cm-gutters > .cm-gutter")];
    expect(
      gutters.map((gutter) => [...gutter.classList].filter((name) => name !== "cm-gutter")),
    ).toEqual([["cm-lineNumbers"], ["cm-foldGutter"]]);
    expect(document.querySelectorAll(".cm-content .cm-line[class*='step']")).toHaveLength(0);
  });
});
