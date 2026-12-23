// The block « Transaction » in the editor (ADR 0062): added, filled, read and refused what it
// cannot hold. The fake API and the texts it serves: fixtures.tsx.
import "../styles.css";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import { setPreferences } from "#src/lib/preferences";
import { renderApp } from "#src/testing";
import { code, label, open, served, SHIP_ORDER, SOON } from "#src/visual-edit/fixtures";

const file = (
  run: string,
) => `import { emit, sleep, Step, transaction, Workflow } from "@repo/workflow";
import { invoicesTable, sitesTable } from "@repo/db";
import { Inject } from "@nestjs/common";
import { type Db } from "@repo/db";
import { eq } from "drizzle-orm";
import { WORKFLOW_DB } from "#src/workflows/workflows.module";

@Workflow({ slug: "ship-order", name: "Validate an invoice", trigger: { type: "manual" } })
export class ShipOrderWorkflow {
  constructor(@Inject(WORKFLOW_DB) private readonly db: Db) {}

  async run(input: { invoice_id: string; site_id: string }) {
${run}
  }

  @Step({ transactional: true })
  async validate(id: string) {
    await this.db.update(invoicesTable).set({ status: "valid" }).where(eq(invoicesTable.id, id));
  }

  @Step({ transactional: true })
  async closeBoth(id: string, site: string) {
    await this.db.update(invoicesTable).set({ status: "closed" }).where(eq(invoicesTable.id, id));
    await this.db.update(sitesTable).set({ status: "closed" }).where(eq(sitesTable.id, site));
  }
}
`;
const BLOCK = file(`    await transaction("close", async () => {
      await this.validate(input.invoice_id);
      await emit("invoice.closed", { id: input.invoice_id });
    });
    await this.closeBoth(input.invoice_id, input.site_id);`);

const opened = (text: string, view: "organigram" | "pile" = "organigram") => {
  served.shipOrder = text;
  setPreferences({ editorView: view });
  return renderApp(`/projects/boutique/editor?path=${SHIP_ORDER}`, { keepPreferences: true });
};

describe("the Transaction block", () => {
  it("is added from the menu, empty, then filled from its button", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    await screen.getByRole("button", { name: "Ajouter après" }).click();
    const menu = screen.getByRole("dialog", { name: "Ajouter après label" });
    await userEvent.keyboard("transac");
    const option = menu.getByRole("option", { name: "Transaction", exact: true });
    await expect.element(option).toBeVisible();
    await expect.element(menu.getByText(/si l'une échoue, rien de ce qu'elles ont/)).toBeVisible();
    await option.click();
    await expect.poll(code, SOON).toContain('await transaction("save", async () => {});');

    const drawer = screen.getByRole("complementary", { name: "save · Transaction" });
    await expect.element(drawer.getByText(/^Tout ou rien :/), SOON).toBeVisible();
    await drawer.getByRole("button", { name: "Dans la transaction", exact: true }).click();
    await screen
      .getByRole("dialog", { name: "Ajouter dans la transaction de save" })
      .getByRole("option", { name: "Étape de code", exact: true })
      .click();
    await expect
      .poll(code, SOON)
      .toMatch(
        /await transaction\("save", async \(\) => \{\n\s+await this\.runCode\(\);\n\s+\}\);/,
      );
  });

  it("offers in it neither a pause, nor a wait, a launch or another transaction", async () => {
    const screen = await opened(BLOCK);
    await screen.getByRole("button", { name: /^close Transaction/ }).click();
    const offered = async (button: string, dialog: string) => {
      await screen.getByRole("button", { name: button, exact: true }).click();
      const menu = screen.getByRole("dialog", { name: dialog });
      await expect.element(menu.getByRole("option", { name: "Si", exact: true })).toBeVisible();
      const found = menu.getByRole("option").elements().map(label);
      await userEvent.keyboard("{Escape}");
      return found;
    };
    const REFUSED = ["Transaction", "Dormir", "Lancer un workflow", "Attendre un événement"];
    const inside = await offered("Dans la transaction", "Ajouter dans la transaction de close");
    expect(inside).toEqual(expect.arrayContaining(["Essayer", "Groupe", "Émettre"]));
    expect(inside.filter((kind) => REFUSED.includes(kind ?? ""))).toEqual([]);
    const after = await offered("Ajouter après", "Ajouter après close");
    expect(after).toEqual(expect.arrayContaining(REFUSED));
  });

  it("adds a wait for its turn in the block only, and edits its name and its value", async () => {
    const screen = await opened(BLOCK);
    await screen.getByRole("button", { name: /^close Transaction/ }).click();
    await screen.getByRole("button", { name: "Dans la transaction", exact: true }).click();
    const menu = screen.getByRole("dialog", { name: "Ajouter dans la transaction de close" });
    await menu.getByRole("option", { name: "Attendre son tour", exact: true }).click();
    await expect.poll(code, SOON).toContain('await lock("invoices", input.invoice_id);');
    expect(code()).toMatch(/import \{[^}]*\block\b[^}]*\} from "@repo\/workflow";/);

    // Its drawer says what it waits on, and writes what is changed there.
    const drawer = screen.getByRole("complementary", { name: /Attendre son tour/ });
    const scope = drawer.getByRole("textbox", { name: "De", exact: true });
    await expect.element(scope, SOON).toHaveValue("invoices");
    await scope.fill("equipment");
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain('await lock("equipment", input.invoice_id);');

    // Outside of a block it would be let go at once: the menu does not offer it.
    await userEvent.keyboard("{Escape}");
    await screen.getByRole("button", { name: /^close Transaction/ }).click();
    await screen.getByRole("button", { name: "Ajouter après", exact: true }).click();
    const after = screen.getByRole("dialog", { name: "Ajouter après close" });
    await expect.element(after.getByRole("option", { name: "Si", exact: true })).toBeVisible();
    await expect
      .element(after.getByRole("option", { name: "Attendre son tour", exact: true }))
      .not.toBeInTheDocument();
  });

  it("is a frame of the flowchart and a block of the stack that folds", async () => {
    const screen = await opened(BLOCK);
    await expect
      .element(screen.getByRole("button", { name: "close Transaction 1 étape" }), SOON)
      .toBeVisible();
    await screen.getByRole("button", { name: "Pile", exact: true }).click();
    const step = screen.getByRole("button", { name: /^validate Mettre à jour/ });
    await expect.element(step, SOON).toBeVisible();
    await screen.getByRole("button", { name: "Replier close" }).click();
    await expect.element(step).not.toBeInTheDocument();
  });

  it("keeps its word for itself: a transactional step is what it does, and says how it writes", async () => {
    const screen = await opened(BLOCK);
    await screen.getByRole("button", { name: /^closeBoth Étape de code/ }).click();
    const drawer = screen.getByRole("complementary", { name: "closeBoth · Étape de code" });
    await expect.element(drawer.getByText(/^En transaction : ses écritures/)).toBeVisible();
  });

  it("marks a pause written in it, and says why", async () => {
    const why = /Une transaction ne peut pas attendre : la base resterait bloquée/;
    const screen = await opened(
      BLOCK.replace("await emit(", 'await sleep("1h", { key: "later" });\n      await emit('),
    );
    await expect.element(screen.getByRole("img", { name: why }), SOON).toBeVisible();
  });

  it("marks a transaction written in it, on its frame and on its row", async () => {
    const why = /Une transaction n'en contient pas d'autre/;
    const screen = await opened(
      BLOCK.replace(
        "await emit(",
        'await transaction("inner", async () => {});\n      await emit(',
      ),
    );
    await expect
      .element(screen.getByRole("button", { name: /^inner Transaction/ }), SOON)
      .toBeVisible();
    // One mark: on the one in the other, not on the one that holds it.
    await expect.poll(() => screen.getByRole("img", { name: why }).elements().length).toBe(1);
    await screen.getByRole("button", { name: "Pile", exact: true }).click();
    await expect
      .element(
        screen.getByRole("button", { name: /^inner Transaction/ }).getByRole("img", { name: why }),
        SOON,
      )
      .toBeVisible();
  });

  it("says that a return in it leaves it, not a group", async () => {
    const screen = await opened(
      file(`    await transaction("close", async () => {
      return this.validate(input.invoice_id);
    });`),
    );
    await expect
      .element(screen.getByRole("button", { name: /^Sortir de la transaction/ }), SOON)
      .toBeVisible();
  });
});
