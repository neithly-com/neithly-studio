// Adding, removing and renaming the parts of a workflow, from the menus and the « + ».
// The fake API and the texts it serves: fixtures.tsx.
import "../styles.css";
import * as elementIndex from "@repo/element-index";
import { http } from "msw";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { setPreferences } from "#src/lib/preferences";
import { project } from "#src/test-fixtures";
import { optionsOf, pick, renderApp } from "#src/testing";
import {
  AT,
  CHARGE,
  CHARGE_ORDER,
  INDEXED,
  LEGACY_SYNC,
  REFUND_ORDER,
  SHIP_ORDER,
  SOON,
  code,
  codeIn,
  holdFormat,
  indexOf,
  label,
  open,
  served,
  worker,
} from "#src/visual-edit/fixtures";

// The writer as it is, each of its functions a spy: a test makes it throw once.
vi.mock("@repo/element-index", { spy: true });

describe("adding, removing and renaming parts", () => {
  it("removes a part from its drawer at once, with what nothing reads any more", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    await drawer.getByRole("button", { name: "Supprimer" }).click();

    await expect.poll(code, SOON).not.toContain("this.label()");
    expect(code()).not.toContain("async label()");
    expect(code()).not.toContain("@repo/workflow/runtime");
    await expect.element(drawer).not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("button", { name: /^label Appel HTTP/ }))
      .not.toBeInTheDocument();
  });

  it("puts adding and removing side by side, Supprimer last", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    const add = drawer.getByRole("button", { name: "Ajouter après" });
    await expect.element(add).toBeVisible();
    const after = add.element().getBoundingClientRect();
    const remove = drawer
      .getByRole("button", { name: "Supprimer" })
      .element()
      .getBoundingClientRect();
    expect(remove.top).toBe(after.top);
    expect(remove.left).toBeGreaterThan(after.right);
  });

  it("adds a part after another, and first in a part of a block, its drawer open on it", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    await screen.getByRole("button", { name: "Ajouter après" }).click();
    const menu = screen.getByRole("dialog", { name: "Ajouter après label" });
    await menu.getByRole("option", { name: "Dormir", exact: true }).click();

    await expect.element(menu, SOON).not.toBeInTheDocument();
    await expect
      .poll(code, SOON)
      .toContain('await this.label();\n        await sleep("1h", { key: "pause" });');
    await expect
      .element(screen.getByRole("button", { name: /^pause Dormir 1h$/ }), SOON)
      .toBeVisible();
    // The part added is chosen: its drawer is open on what is left to set.
    await expect
      .element(screen.getByRole("complementary", { name: "pause · Dormir" }), SOON)
      .toBeVisible();

    await screen.getByRole("button", { name: /^Essayer/ }).click();
    await screen.getByRole("button", { name: "Dans Toujours" }).click();
    await screen
      .getByRole("dialog", { name: "Ajouter dans Toujours d'Essayer" })
      .getByRole("option", { name: "Étape de code", exact: true })
      .click();
    await expect.poll(code, SOON).toContain("} finally {\n        await this.runCode();\n      }");
    expect(code()).toContain("@Step()\n  async runCode() {}");
    await expect
      .element(screen.getByRole("complementary", { name: "runCode · Étape de code" }), SOON)
      .toBeVisible();
  });

  it("adds a Rendre from the menu, its form open on what it returns (R35)", async () => {
    const screen = await open();
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    await menu.getByRole("option", { name: "Rendre", exact: true }).click();

    await expect.element(menu, SOON).not.toBeInTheDocument();
    await expect.poll(code, SOON).toContain("return {};");
    const drawer = screen.getByRole("complementary", { name: "Rendre · Rendre" });
    await expect.element(drawer, SOON).toBeVisible();
    await expect.element(drawer.getByRole("region", { name: "Rendu" })).toBeVisible();
  });

  it("puts the node whose name is typed first, before those that only hold the word", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    await screen.getByRole("button", { name: "Ajouter après" }).click();
    const menu = screen.getByRole("dialog", { name: "Ajouter après label" });
    const field = menu.getByRole("combobox");
    for (const [typed, first] of [
      ["si", "Si"],
      ["rendre", "Rendre"],
    ] as const) {
      await field.fill(typed);
      await expect
        .poll(() => menu.getByRole("option").elements()[0]?.textContent?.startsWith(first))
        .toBe(true);
      await expect
        .element(menu.getByRole("option", { name: first, exact: true }))
        .toHaveAttribute("aria-selected", "true");
    }
  });

  it("keeps the whole menu of nodes in the window, opened from the middle of it", async () => {
    await page.viewport(1024, 600);
    onTestFinished(() => page.viewport(1280, 800));
    const screen = await open();
    await expect.element(screen.getByRole("button", { name: /^label Appel HTTP/ })).toBeVisible();
    const add = screen.getByRole("button", {
      name: "Ajouter un bloc après label",
      includeHidden: true,
    });
    add.element().scrollIntoView({ block: "center" });
    await add.click({ force: true });
    const menu = screen.getByRole("dialog", { name: "Ajouter après label" });
    await menu.getByRole("combobox").fill("e");
    await expect
      .poll(() => {
        const box = menu.element().getBoundingClientRect();
        return box.top >= 0 && box.bottom <= window.innerHeight;
      })
      .toBe(true);
  });

  it("adds a loop that repeats while a condition holds, then changes its condition in the drawer", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    await screen.getByRole("button", { name: "Ajouter après" }).click();
    const menu = screen.getByRole("dialog", { name: "Ajouter après label" });
    await menu.getByRole("option", { name: "Tant que", exact: true }).click();

    await expect.element(menu, SOON).not.toBeInTheDocument();
    // Never true to start with: a loop that holds from the first turn would never end.
    await expect.poll(code, SOON).toContain("while (false) {");
    const drawer = screen.getByRole("complementary", { name: /· Répéter$/ });
    await expect.element(drawer, SOON).toBeVisible();
    const condition = drawer.getByRole("group", { name: "Répéter tant que", exact: true });
    await condition.getByRole("button", { name: "Expression" }).click();
    await condition.getByRole("textbox").fill("input.order_id === null");
    await userEvent.keyboard("{Tab}");
    await expect.poll(code, SOON).toContain("while (input.order_id === null) {");
  });

  it("adds a switch with its default case, puts a part in that case, and changes what it looks at", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    await screen.getByRole("button", { name: "Ajouter après" }).click();
    const menu = screen.getByRole("dialog", { name: "Ajouter après label" });
    await menu.getByRole("option", { name: "Selon", exact: true }).click();

    await expect.element(menu, SOON).not.toBeInTheDocument();
    await expect.poll(code, SOON).toContain("switch (true) {\n          default:\n        }");
    const drawer = screen.getByRole("complementary", { name: /· Selon$/ });
    await expect.element(drawer, SOON).toBeVisible();
    // A part with no name of its own says its kind once in the heading, both in its label.
    expect(drawer.element().querySelector("h2")?.textContent?.trim()).toBe("Selon");
    expect(drawer.element().getAttribute("aria-label")).toBe("Selon · Selon");
    const subject = drawer.getByRole("group", { name: "Selon", exact: true });
    await subject.getByRole("button", { name: "Expression" }).click();
    await subject.getByRole("textbox").fill("input.kind");
    await userEvent.keyboard("{Tab}");
    await expect.poll(code, SOON).toContain("switch (input.kind) {");

    await drawer.getByRole("button", { name: "Dans par défaut" }).click();
    await screen
      .getByRole("dialog", { name: /^Ajouter dans par défaut de Selon/ })
      .getByRole("option", { name: "Dormir", exact: true })
      .click();
    await expect
      .poll(code, SOON)
      .toContain('default:\n            await sleep("1h", { key: "pause" });');
  });

  it("adds, renames and removes the cases of a switch from its drawer", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    await screen.getByRole("button", { name: "Ajouter après" }).click();
    const menu = screen.getByRole("dialog", { name: "Ajouter après label" });
    await menu.getByRole("option", { name: "Selon", exact: true }).click();
    const drawer = screen.getByRole("complementary", { name: /· Selon$/ });
    await expect.element(drawer, SOON).toBeVisible();

    // The default case alone: nothing to rename, and it may go while it holds no part.
    const add = drawer.getByRole("textbox", { name: "Ajouter un cas" });
    await add.fill('"paid"');
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain('case "paid":\n            break;\n          default:');
    await expect.element(drawer.getByRole("textbox", { name: "Cas 1" })).toHaveValue('"paid"');
    // The field starts empty again, for the next case.
    await expect.element(drawer.getByRole("textbox", { name: "Ajouter un cas" })).toHaveValue("");

    await drawer.getByRole("textbox", { name: "Cas 1" }).fill('"shipped"');
    // A value changed moves no case: its field keeps the focus while the code is read again, it was
    // disabled for that moment.
    const renamed = drawer.getByRole("textbox", { name: "Cas 1" }).element();
    let disabled = false;
    const seen = new MutationObserver(() => {
      disabled ||= renamed.matches(":disabled");
    });
    seen.observe(renamed, { attributes: true });
    onTestFinished(() => seen.disconnect());
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain('case "shipped":');
    await expect.element(drawer.getByRole("textbox", { name: "Cas 1" })).toHaveValue('"shipped"');

    // A twin is refused, and says why.
    await drawer.getByRole("textbox", { name: "Ajouter un cas" }).fill('"shipped"');
    await userEvent.keyboard("{Enter}");
    await expect.element(drawer.getByText(/déjà un cas pour cette valeur/)).toBeVisible();
    expect(disabled).toBe(false);
    await userEvent.keyboard("{Escape}");

    await drawer.getByRole("button", { name: "Retirer le cas 1" }).click();
    await expect.poll(code, SOON).not.toContain('case "shipped"');
    expect(code()).toContain("default:");
  });

  it("holds the cases while one added before them is read", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    await screen.getByRole("button", { name: "Ajouter après" }).click();
    const menu = screen.getByRole("dialog", { name: "Ajouter après label" });
    await menu.getByRole("option", { name: "Selon", exact: true }).click();
    const drawer = screen.getByRole("complementary", { name: /· Selon$/ });
    const add = drawer.getByRole("textbox", { name: "Ajouter un cas" });
    await add.fill('"paid"');
    await userEvent.keyboard("{Enter}");
    const first = drawer.getByRole("textbox", { name: "Cas 1" });
    await expect.element(first, SOON).toHaveValue('"paid"');
    await expect.element(first).toBeEnabled();
    // A new case goes before the one of `default`, which may hold values: the places move, and a
    // value typed in a field before the code is read would rename another case.
    let held = false;
    const field = first.element();
    const seen = new MutationObserver(() => {
      held ||= field.matches(":disabled");
    });
    seen.observe(field, { attributes: true });
    onTestFinished(() => seen.disconnect());
    await add.fill('"shipped"');
    await userEvent.keyboard("{Enter}");
    await expect.element(drawer.getByRole("textbox", { name: "Cas 2" }), SOON).toBeVisible();
    expect(held).toBe(true);
  });

  it("offers the kinds in groups under its button, and previews the one highlighted", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const opener = screen.getByRole("button", { name: "Ajouter après" });
    await opener.click();
    const menu = screen.getByRole("dialog", { name: "Ajouter après label" });
    const field = menu.getByRole("combobox", { name: "Filtrer les blocs" });
    await expect.element(field).toHaveFocus();
    const offered = (group: string) =>
      menu.getByRole("group", { name: group }).getByRole("option").elements().map(label);
    // No table in the project, no function in its modules: the kinds that need one stay, to
    // create it (owner's ask, 2026-12-09).
    expect(offered("Données")).toEqual([
      "Lire une ligne",
      "Lire des lignes",
      "Compter des lignes",
      "Calculer sur une colonne",
      "Insérer une ligne",
      "Insérer ou mettre à jour une ligne",
      "Mettre à jour",
      "Supprimer des lignes",
    ]);
    expect(offered("Contrôle")).toEqual([
      "Si",
      "Selon",
      "Pour chaque",
      "Tant que",
      "Essayer",
      "Transaction",
      "Groupe",
      "Dormir",
    ]);
    // « Lancer un workflow » is there: charge-order, which a route starts, can be launched.
    expect(offered("Appels")).toEqual([
      "Appel HTTP",
      "Étape de code",
      "Lancer un workflow",
      "Appeler une fonction",
    ]);
    expect(offered("Événements")).toEqual(["Émettre", "Attendre un événement"]);
    expect(offered("Fin")).toEqual(["Rendre", "Échouer"]);
    // At its button: under it, or over it when the page has no room below.
    const button = opener.element().getBoundingClientRect();
    const box = menu.element().getBoundingClientRect();
    expect(box.top >= button.bottom - 1 || box.bottom <= button.top + 1).toBe(true);
    expect(box.left < button.right && box.right > button.left).toBe(true);

    // The first is highlighted, and previewed: what it does, and here the table it lacks.
    const first = menu.getByRole("option", { name: "Lire une ligne", exact: true });
    await expect.element(first).toHaveAttribute("aria-selected", "true");
    expect(field.element().getAttribute("aria-activedescendant")).toBe(first.element().id);
    await expect
      .element(
        menu
          .getByRole("region", { name: "Aperçu : Lire une ligne" })
          .getByRole("button", { name: "Nouvelle table…" }),
      )
      .toBeVisible();

    // One that writes at once: what it does, the code it writes.
    await menu.getByRole("option", { name: "Si", exact: true }).hover();
    const preview = menu.getByRole("region", { name: "Aperçu : Si" });
    await expect.element(preview).toBeVisible();
    expect(preview.element().textContent).toContain(
      "Fait une chose ou une autre selon une condition",
    );
    expect(codeIn(preview)).toBe("if (true) {\n}");

    // Another, under the pointer: its row among those around it, its code, its name.
    await menu.getByRole("option", { name: "Appel HTTP", exact: true }).hover();
    const http = menu.getByRole("region", { name: "Aperçu : Appel HTTP" });
    await expect.element(http).toBeVisible();
    expect(codeIn(http)).toBe(
      'await this.callHttp();\n\n@Step()\nasync callHttp() {\n  return httpRequest({ method: "GET", url: "https://" });\n}',
    );
    expect(http.element().textContent).toContain("labelAppel HTTP");
    expect(http.element().textContent).toContain("callHttpAppel HTTP");
    expect(http.element().textContent).toContain("Nom donné callHttp");
  });

  it("filters the kinds by name or by what they do, accents aside", async () => {
    const screen = await open();
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    const field = menu.getByRole("combobox", { name: "Filtrer les blocs" });
    const offered = () => menu.getByRole("option").elements().map(label);
    await field.fill("etape de");
    // « une étape de celui-ci » is in what Appeler une fonction does.
    expect(offered()).toEqual(["Étape de code", "Appeler une fonction"]);
    // What they do: « pause » is in what Dormir and Attendre do.
    await field.fill("pause");
    expect(offered()).toEqual(["Dormir", "Attendre un événement"]);
    await expect
      .element(menu.getByRole("option", { name: "Dormir", exact: true }))
      .toHaveAttribute("aria-selected", "true");
    await field.fill("zzz");
    expect(offered()).toEqual([]);
    await expect.element(menu.getByText("Aucun bloc ne répond à « zzz ».")).toBeVisible();
  });

  it("reads a short word in the names only, so that « si » does not offer Selon or Essayer", async () => {
    const screen = await open();
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    const offered = () => menu.getByRole("option").elements().map(label);
    // « si » is in what Selon, Essayer and Transaction do (« comme plusieurs Si », « si l'une échoue »).
    await menu.getByRole("combobox", { name: "Filtrer les blocs" }).fill("si");
    expect(offered()).toEqual(["Si"]);
  });

  it("adds a failure with the code 400, the refusal of an input", async () => {
    const screen = await open();
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    await menu.getByRole("option", { name: "Échouer", exact: true }).click();
    await expect.poll(code, SOON).toContain('throw new WorkflowError(400, "Failed");');
  });

  it("moves with the arrows, adds with Entrée, and gives the focus back on Échap", async () => {
    const screen = await open();
    const end = screen.getByRole("button", {
      name: "Ajouter un bloc à la fin du workflow",
      includeHidden: true,
    });
    await end.click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    await userEvent.keyboard("{ArrowUp}");
    await expect
      .element(menu.getByRole("option", { name: "Échouer", exact: true }))
      .toHaveAttribute("aria-selected", "true");
    // Round to the first, then down the eight rows of Données to Si, Selon and Pour chaque.
    await userEvent.keyboard(
      "{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}",
    );
    await expect.element(menu.getByRole("region", { name: "Aperçu : Pour chaque" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(menu).not.toBeInTheDocument();
    await expect.element(end).toHaveFocus();
    expect(served.formatRequests).toBe(0);

    await end.click();
    await userEvent.keyboard(
      // Past « Selon » and « Tant que », to Essayer.
      "{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{Enter}",
    );
    await expect
      .poll(code, SOON)
      .toContain(
        'throw new WorkflowError(400, "No order");\n    }\n    try {\n    } catch {\n    }\n  }',
      );
  });

  it("names a part by its kind, numbered once the code has the name", async () => {
    const screen = await open();
    const addAtEnd = async () => {
      await screen
        .getByRole("button", {
          name: "Ajouter un bloc à la fin du workflow",
          includeHidden: true,
        })
        .click();
      const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
      await menu.getByRole("combobox", { name: "Filtrer les blocs" }).fill("code");
      return menu;
    };
    let menu = await addAtEnd();
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain("@Step()\n  async runCode() {}");
    await expect.element(menu).not.toBeInTheDocument();
    // Its row is there too: it moves the button at the end, and another would take the click.
    await expect
      .element(screen.getByRole("complementary", { name: "runCode · Étape de code" }), SOON)
      .toBeVisible();

    menu = await addAtEnd();
    await expect
      .element(menu.getByRole("region", { name: "Aperçu : Étape de code" }))
      .toMatchTextContent("Nom donné runCode2");
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain("await this.runCode();\n    await this.runCode2();");
    expect(code()).toContain("@Step()\n  async runCode2() {}");
  });

  it("adds at the end an emission of an event of its application, imported", async () => {
    const screen = await open();
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    await menu.getByRole("option", { name: "Émettre", exact: true }).hover();
    const event = menu.getByRole("combobox", { name: "Événement" });
    // Only the events of its application: one of a shared package is not offered yet.
    expect(await optionsOf(event)).toEqual(["order.paid", "order.shipped"]);
    await pick(event, "order.shipped");
    await expect
      .poll(() => codeIn(menu.getByRole("region", { name: "Aperçu : Émettre" })))
      .toBe("await emit(orderShippedEvent, {});");
    await menu.getByRole("option", { name: "Émettre", exact: true }).click();

    await expect.poll(code, SOON).toContain("await emit(orderShippedEvent, {});\n  }");
    expect(code()).toContain(
      'import { orderShippedEvent } from "#src/orders/events/order-shipped.event";',
    );
  });

  // The console read no emitter for an event a step « Émettre » sent: the decorator, which the
  // admin API describes the workflow from, did not say it (test of 2026-12-13).
  it("declares in the decorator the event a new emission sends", async () => {
    const screen = await open();
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    await menu.getByRole("option", { name: "Émettre", exact: true }).hover();
    await pick(menu.getByRole("combobox", { name: "Événement" }), "order.shipped");
    await menu.getByRole("option", { name: "Émettre", exact: true }).click();

    await expect.poll(code, SOON).toContain("await emit(orderShippedEvent, {});\n  }");
    expect(code()).toContain(
      '@Workflow({ slug: "ship-order", trigger: { type: "manual" }, emits: ["order.shipped"] })',
    );
  });

  /** A workflow of the index an event starts, which emits `emits`. */
  const startedOn = (
    slug: string,
    event: string,
    emits: string[] = [],
    path = `apps/api/src/orders/workflows/${slug}.workflow.ts`,
  ) => ({
    kind: "workflow",
    path,
    at: AT,
    slug,
    version: 1,
    trigger: { type: "event", event },
    emits,
    waits: [],
  });

  it("launches another workflow of its application directly, whatever starts it (V3-ajouter-etape, ST-13)", async () => {
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf([
          ...INDEXED,
          startedOn("notify-carrier", "order.shipped"),
          startedOn("invoice-order", "order.paid"),
          // Started by an event nobody here declares, or by hand: offered all the same, a launch
          // starts it directly. Written in a package: not offered.
          startedOn("remind", "invoice.sent"),
          { ...startedOn("by-hand", "order.paid"), trigger: { type: "manual" } },
          startedOn("bill", "order.paid", [], "packages/billing/src/bill.workflow.ts"),
        ]),
      ),
    );
    const screen = await open();
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    const project = menu.getByRole("group", { name: "Workflows du projet" });
    // Not one item each until a word finds them: « Lancer un workflow » stands for them all.
    await menu.getByRole("option", { name: "Lancer un workflow", exact: true }).hover();
    expect(project.query()).toBeNull();

    // « Lancer un workflow » chooses it in its preview.
    const chosen = menu.getByRole("combobox", { name: "Workflow" });
    expect(await optionsOf(chosen)).toEqual([
      "by-hand",
      "charge-order",
      "invoice-order",
      "notify-carrier",
      "remind",
    ]);
    await pick(chosen, "notify-carrier");
    await expect
      .poll(() => codeIn(menu.getByRole("region", { name: "Aperçu : Lancer un workflow" })))
      .toBe('await launch("notify-carrier", {});');

    // Each one of the project in one click once its name is typed.
    await menu.getByRole("combobox", { name: "Filtrer les blocs" }).fill("invoice");
    await expect.element(project).toBeVisible();
    expect(project.getByRole("option").elements().map(label)).toEqual(["invoice-order"]);
    const invoice = project.getByRole("option", { name: "invoice-order", exact: true });
    await invoice.hover();
    const preview = menu.getByRole("region", { name: "Aperçu : invoice-order" });
    await expect.poll(() => codeIn(preview)).toBe('await launch("invoice-order", {});');
    await invoice.click();
    await expect.poll(code, SOON).toContain('await launch("invoice-order", {});\n  }');
    expect(code()).toMatch(/import \{[^}]*\blaunch\b[^}]*\} from "@repo\/workflow";/);
  });

  it("leaves out a workflow that would launch this one again, at any depth, by an event or by a launch", async () => {
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf([
          ...INDEXED,
          {
            kind: "event",
            path: "apps/api/src/orders/events/order-archived.event.ts",
            at: AT,
            declaredAs: "orderArchivedEvent",
            name: "order.archived",
            fields: ["order_id"],
          },
          // This one, as the index knows it: order.shipped starts it.
          startedOn("ship-order", "order.shipped", [], SHIP_ORDER),
          // Launched directly, it does not start this one: offered, though order.shipped would.
          startedOn("notify-carrier", "order.shipped"),
          // order.paid starts it, which emits order.shipped: back to this one.
          startedOn("invoice-order", "order.paid", ["order.shipped"]),
          startedOn("archive-order", "order.archived"),
          // Launches this one directly: back to it, as an event would.
          {
            ...startedOn("by-hand", "order.paid"),
            trigger: { type: "manual" },
            launches: ["ship-order"],
          },
          // A loop of its own, which never comes back here: offered, and the search ends.
          startedOn("sweep", "order.archived", ["order.archived"]),
        ]),
      ),
    );
    const screen = await open();
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    await menu.getByRole("option", { name: "Lancer un workflow", exact: true }).hover();
    const chosen = menu.getByRole("combobox", { name: "Workflow" });
    await expect.element(chosen).toBeVisible();
    expect(await optionsOf(chosen)).toEqual([
      "archive-order",
      "charge-order",
      "notify-carrier",
      "sweep",
    ]);
  });

  it("leaves out launching a workflow when the application has no other, without a word", async () => {
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf(INDEXED.filter((element) => element.kind !== "workflow")),
      ),
    );
    const screen = await open();
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    await expect.element(menu.getByRole("option", { name: "Dormir", exact: true })).toBeVisible();
    expect(menu.getByRole("group", { name: "Workflows du projet" }).query()).toBeNull();
    expect(
      menu.getByRole("option", { name: "Lancer un workflow", exact: true }).query(),
    ).toBeNull();
    // The owner's ask of 2026-12-09: the foot of the menu no longer lists what is left out.
    expect(menu.getByText(/^Pas ici/).query()).toBeNull();
  });

  it("runs a node of a module as a step, in a group of its category (#777)", async () => {
    const node = (slug: string, en: string, fr: string, icon?: string) => ({
      kind: "node",
      path: `packages/neithly-com--basic-auth/src/${slug}.node.ts`,
      at: AT,
      extension: "neithly-com--basic-auth",
      slug,
      label: { en, fr },
      description: { en: `${en}.`, fr: `${fr}.` },
      category: "auth",
      ...(icon ? { icon } : {}),
      schema: {
        fields: [
          { name: "password", type: "text", code: "z.string()", at: AT },
          { name: "hash", type: "text", code: "z.string()", at: AT },
        ],
      },
    });
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf([
          ...INDEXED,
          node("verify-password", "Verify a password", "Vérifier un mot de passe", "shield-check"),
          node("hash-password", "Hash a password", "Chiffrer un mot de passe", "key-round"),
        ]),
      ),
    );
    const screen = await open();
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    const group = menu.getByRole("group", { name: "Extensions · auth" });
    await expect.element(group).toBeVisible();
    expect(group.getByRole("option").elements().map(label)).toEqual([
      "Chiffrer un mot de passe",
      "Vérifier un mot de passe",
    ]);

    const hash = group.getByRole("option", { name: "Chiffrer un mot de passe", exact: true });
    await hash.hover();
    const preview = menu.getByRole("region", { name: "Aperçu : Chiffrer un mot de passe" });
    await expect.element(preview).toMatchTextContent(/Chiffrer un mot de passe\./);
    await hash.click();
    await expect
      .poll(code, SOON)
      .toContain(
        'return runExtensionNode("neithly-com--basic-auth", "hash-password", { password: "", hash: "" });',
      );
    expect(code()).toContain("const hashPassword = await this.hashPassword();");
    expect(code()).toContain('import { runExtensionNode } from "#src/extensions";');
  });

  it("adds a node by its function in an application that has it", async () => {
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf([
          ...INDEXED,
          {
            kind: "node" as const,
            path: "packages/neithly-com--basic-auth/src/hash-password.node.ts",
            at: AT,
            extension: "neithly-com--basic-auth",
            slug: "hash-password",
            label: { en: "Hash a password", fr: "Chiffrer un mot de passe" },
            calledAs: [
              { app: "other", object: "Other", function: "hash" },
              { app: "api", object: "BasicAuth", function: "hashPassword" },
            ],
            schema: {
              fields: [
                { name: "password", type: "text", code: "z.string()", at: AT },
                {
                  name: "cost",
                  type: "number",
                  optional: true,
                  code: "z.number().optional()",
                  at: AT,
                },
              ],
            },
          },
        ]),
      ),
    );
    const screen = await open();
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    await screen
      .getByRole("dialog", { name: "Ajouter à la fin du workflow" })
      .getByRole("option", { name: "Chiffrer un mot de passe", exact: true })
      .click();
    await expect.poll(code, SOON).toContain('return BasicAuth.hashPassword({ password: "" });');
    expect(code()).toContain('import { BasicAuth } from "#src/extensions";');
  });

  /** A function of the index, its steps by method and parameters, provided by `modules`. */
  const provided = (
    slug: string,
    steps: Record<string, { name: string; type?: string }[]>,
    modules: string[],
    path = `apps/api/src/billing/functions/${slug}.function.ts`,
  ) => ({
    kind: "function",
    path,
    at: AT,
    declaredAs: `${slug.charAt(0).toUpperCase()}${slug.slice(1).replaceAll(/-(\w)/g, (_, next: string) => next.toUpperCase())}`,
    slug,
    steps: Object.entries(steps).map(([method, parameters]) => ({ method, at: AT, parameters })),
    modules,
  });

  it("calls a step of a function a module of this workflow provides, injected in its class (V3-ajouter-etape)", async () => {
    const ORDERS_MODULE = "apps/api/src/orders/orders.module.ts";
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf([
          ...INDEXED,
          // This one, as the index knows it: the orders module provides it.
          {
            kind: "workflow",
            path: SHIP_ORDER,
            at: AT,
            declaredAs: "ShipOrderWorkflow",
            slug: "ship-order",
            version: 1,
            trigger: { type: "manual" },
            emits: [],
            waits: [],
            modules: [ORDERS_MODULE],
          },
          provided("invoices", { send: [{ name: "orderId", type: "string" }], remind: [] }, [
            "apps/api/src/billing/billing.module.ts",
            ORDERS_MODULE,
          ]),
          provided("carrier-labels", { print: [] }, [ORDERS_MODULE]),
          // Provided by another module only, or written in a package: not offered.
          provided("refunds", { pay: [] }, ["apps/api/src/billing/billing.module.ts"]),
          provided("audit", { log: [] }, [ORDERS_MODULE], "packages/audit/src/audit.function.ts"),
        ]),
      ),
    );
    const screen = await open();
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    const project = menu.getByRole("group", { name: "Fonctions du projet" });

    // « Appeler une fonction » chooses it in its preview; its field is its slug, camelCased, and
    // the preview shows the constructor that injects it. Not one item each without a word.
    await menu.getByRole("option", { name: "Appeler une fonction", exact: true }).hover();
    expect(project.query()).toBeNull();
    const chosen = menu.getByRole("combobox", { name: "Fonction" });
    await expect.element(chosen).toHaveValue("carrier-labels.print");
    expect(await optionsOf(chosen)).toEqual([
      "carrier-labels.print",
      "invoices.remind",
      "invoices.send",
    ]);
    await expect
      .poll(() => codeIn(menu.getByRole("region", { name: "Aperçu : Appeler une fonction" })))
      .toBe(
        "constructor(private readonly carrierLabels: CarrierLabels) {}\n\nawait this.carrierLabels.print();",
      );
    await pick(chosen, "invoices.remind");
    await expect
      .poll(() => codeIn(menu.getByRole("region", { name: "Aperçu : Appeler une fonction" })))
      .toBe("constructor(private readonly invoices: Invoices) {}\n\nawait this.invoices.remind();");

    // Each step in one click once its name is typed: injected, imported, then its drawer gives
    // its inputs.
    await menu.getByRole("combobox", { name: "Filtrer les blocs" }).fill("invoices.");
    await expect.element(project).toBeVisible();
    expect(project.getByRole("option").elements().map(label)).toEqual([
      "invoices.remind",
      "invoices.send",
    ]);
    const send = project.getByRole("option", { name: "invoices.send", exact: true });
    await send.hover();
    const preview = menu.getByRole("region", { name: "Aperçu : invoices.send" });
    await expect.element(preview).toMatchTextContent("sous la clé invoices.send.");
    await expect
      .poll(() => codeIn(preview))
      .toBe("constructor(private readonly invoices: Invoices) {}\n\nawait this.invoices.send();");
    await send.click();
    await expect.poll(code, SOON).toContain("    await this.invoices.send();\n  }");
    expect(code()).toContain(
      "export class ShipOrderWorkflow {\n  constructor(private readonly invoices: Invoices) {}\n",
    );
    expect(code()).toContain(
      'import { Invoices } from "#src/billing/functions/invoices.function";',
    );
    const inputs = screen
      .getByRole("complementary", { name: "invoices.send · Fonction" })
      .getByRole("region", { name: "Entrées" });
    await expect
      .element(inputs.getByRole("group", { name: "orderId", exact: true }), SOON)
      .toBeVisible();
  });

  it("offers to create a function when no module of this workflow provides one", async () => {
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf([
          ...INDEXED,
          provided("invoices", { send: [] }, ["apps/api/src/billing/billing.module.ts"]),
        ]),
      ),
    );
    const screen = await open();
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    await expect.element(menu.getByRole("option", { name: "Dormir", exact: true })).toBeVisible();
    expect(menu.getByRole("group", { name: "Fonctions du projet" }).query()).toBeNull();
    // The kind stays (owner's ask, 2026-12-09): chosen, it creates the function to call.
    await menu.getByRole("combobox", { name: "Filtrer les blocs" }).fill("Appeler une");
    const preview = menu.getByRole("region", { name: "Aperçu : Appeler une fonction" });
    await expect
      .element(
        preview.getByText(
          "Aucun module de ce workflow ne fournit encore de fonction : créez-en une, le nœud appellera sa première étape, run.",
        ),
      )
      .toBeVisible();
    await expect.element(preview.getByRole("button", { name: "Nouvelle fonction…" })).toBeVisible();
    expect(menu.getByText(/^Pas ici/).query()).toBeNull();
  });

  it("leaves out what cannot go there, without a word at its foot", async () => {
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf(INDEXED.filter((element) => !element.path.startsWith("apps/"))),
      ),
    );
    const screen = await open(LEGACY_SYNC);
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    await expect.element(menu.getByRole("option", { name: "Dormir", exact: true })).toBeVisible();
    for (const name of ["Appel HTTP", "Étape de code"]) {
      expect(menu.getByRole("option", { name, exact: true }).query(), name).toBeNull();
    }
    // The owner's ask of 2026-12-09: the foot of the menu no longer lists what is left out, and
    // what lacks only its event stays, to create it.
    expect(menu.getByText(/^Pas ici/).query()).toBeNull();
    for (const name of ["Émettre", "Attendre un événement"]) {
      await expect.element(menu.getByRole("option", { name, exact: true })).toBeVisible();
    }
  });

  it("adds at the end of a workflow that answers before what it returns", async () => {
    const screen = await open(REFUND_ORDER);
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    await menu.getByRole("option", { name: "Étape de code", exact: true }).click();

    await expect
      .poll(code, SOON)
      .toContain("    }\n    await this.runCode();\n    return { refunded: true };");
  });

  it("adds between two rows from the « + » the pointer shows, and at the end of a block", async () => {
    const screen = await open();
    const between = screen.getByRole("button", {
      name: "Ajouter un bloc après label",
      includeHidden: true,
    });
    await expect.element(between).toBeInTheDocument();
    // Out of sight until the pointer comes, and out of the way of the keyboard and of a screen
    // reader: they have the « + » of the chosen row.
    const plus = () => getComputedStyle(between.element().lastElementChild as Element).opacity;
    expect(plus()).toBe("0");
    expect(between.element().getAttribute("tabindex")).toBe("-1");
    expect(screen.getByRole("button", { name: "Ajouter un bloc après label" }).query()).toBeNull();
    await between.hover();
    await expect.poll(plus).toBe("1");
    await between.click();
    await screen
      .getByRole("dialog", { name: "Ajouter après label" })
      .getByRole("option", { name: "Dormir", exact: true })
      .click();
    await expect
      .poll(code, SOON)
      .toContain(
        'await this.label();\n        await sleep("1h", { key: "pause" });\n        await sleep("1h", { key: "cool_down" });',
      );

    // After the last part of a block: in it.
    await screen
      .getByRole("button", { name: "Ajouter un bloc après cool_down", includeHidden: true })
      .click();
    await screen
      .getByRole("dialog", { name: "Ajouter après cool_down" })
      .getByRole("option", { name: "Étape de code", exact: true })
      .click();
    await expect
      .poll(code, SOON)
      .toContain(
        'await sleep("1h", { key: "cool_down" });\n        await this.runCode();\n      } catch {',
      );

    // After the block, on the same edge: left of the indent of what it holds.
    await screen
      .getByRole("button", { name: "Ajouter un bloc après shipping", includeHidden: true })
      .click({ position: { x: 9, y: 5 } });
    await screen
      .getByRole("dialog", { name: "Ajouter après shipping" })
      .getByRole("option", { name: "Étape de code", exact: true })
      .click();
    await expect.poll(code, SOON).toContain("    });\n    await this.runCode2();\n    if (");
  });

  it("shows the two « + » of the chosen row, which Tab reaches, and Entrée opens the menu", async () => {
    const screen = await open();
    const row = screen.getByRole("button", { name: /^label Appel HTTP/ });
    await row.click();
    const above = screen.getByRole("button", {
      name: "Ajouter un bloc dans Essayer d'Essayer",
    });
    const below = screen.getByRole("button", { name: "Ajouter un bloc après label" });
    for (const plus of [above, below]) {
      await expect.element(plus).toHaveAttribute("tabindex", "0");
      await expect
        .poll(() => getComputedStyle(plus.element().lastElementChild as Element).opacity)
        .toBe("1");
    }
    // The others stay out of the way of the keyboard.
    expect(
      screen
        .getByRole("button", { name: "Ajouter un bloc après cool_down", includeHidden: true })
        .element()
        .getAttribute("tabindex"),
    ).toBe("-1");
    (row.element() as HTMLElement).focus();
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    await expect.element(above).toHaveFocus();
    await userEvent.keyboard("{Tab}{Tab}");
    await expect.element(below).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    const menu = screen.getByRole("dialog", { name: "Ajouter après label" });
    await expect.element(menu.getByRole("combobox", { name: "Filtrer les blocs" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(menu).not.toBeInTheDocument();
    await expect.element(below).toHaveFocus();
  });

  it("adds in a branch with no part from its place, « Sinon » before it", async () => {
    const screen = await open();
    const sinon = screen.getByRole("button", { name: /^Ajouter dans Sinon d/ });
    await expect.element(sinon).toMatchTextContent("Ajouter dans Sinon");
    await sinon.click();
    await screen
      .getByRole("dialog", { name: /^Ajouter dans Sinon d/ })
      .getByRole("option", { name: "Étape de code", exact: true })
      .click();
    await expect.poll(code, SOON).toMatch(/\} else \{\n\s+await this\.runCode\(\);\n\s+\}/);
  });

  it("adds in a workflow with no part, from a button whose name holds its words", async () => {
    served.chargeOrder = CHARGE.replace("    await this.charge();\n", "");
    const screen = await open(CHARGE_ORDER);
    // What a screen reader says holds what is shown, so the button is found by its words too.
    const add = screen.getByRole("button", { name: "Ajouter un bloc au début du workflow" });
    await expect.element(add).toMatchTextContent("Ajouter un bloc");
    await add.click();
    await screen
      .getByRole("dialog", { name: "Ajouter au début du workflow" })
      .getByRole("option", { name: "Étape de code", exact: true })
      .click();
    await expect
      .poll(code, SOON)
      .toMatch(/async run\(input: \{ order_id: string \}\) \{\n\s+await this\.runCode\(\);\n\s+\}/);
  });

  it("offers no « + » after a Rendre or an Échouer, nor in what undoes a step", async () => {
    const screen = await open(REFUND_ORDER);
    await expect
      .element(
        screen.getByRole("button", {
          name: "Ajouter un bloc à la fin du workflow",
          includeHidden: true,
        }),
      )
      .toBeInTheDocument();
    expect(
      screen
        .getByRole("button", { name: "Ajouter un bloc après Rendre", includeHidden: true })
        .query(),
    ).toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Ajouter un bloc après 404", includeHidden: true })
        .query(),
    ).toBeNull();
    await screen.getByRole("button", { name: "Déplier Pour défaire : cancelRefund" }).click();
    await expect.element(screen.getByRole("button", { name: /^cancelRefund/ })).toBeVisible();
    expect(
      screen
        .getByRole("button", { name: "Ajouter un bloc après cancelRefund", includeHidden: true })
        .query(),
    ).toBeNull();
  });

  it("renames a part from its row, on a double-click or F2: Entrée keeps, Échap gives up", async () => {
    const screen = await open();
    const row = screen.getByRole("button", { name: /^label Appel HTTP/ });
    // On its name: the first click opens the drawer, which leaves the row where it is.
    await row.dblClick({ position: { x: 60, y: 20 } });
    const field = screen.getByRole("textbox", { name: "Nouveau nom de label" });
    await expect.element(field).toHaveFocus();
    // Chosen as by a click: its drawer is open.
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    await expect.element(drawer).toBeVisible();
    await field.fill("print");
    // Échap is the field's: the drawer stays.
    await userEvent.keyboard("{Escape}");
    await expect.element(field).not.toBeInTheDocument();
    await expect.element(row).toHaveFocus();
    await expect.element(drawer).toBeVisible();
    expect(code()).toContain("await this.label();");

    // A name the code cannot take is said under it, the field kept.
    await userEvent.keyboard("{F2}");
    await expect.element(field).toHaveFocus();
    await field.fill("2x");
    await userEvent.keyboard("{Enter}");
    await expect.element(field, SOON).toHaveAttribute("aria-invalid", "true");
    await expect.element(field).toHaveAccessibleDescription(/.+/);
    expect(code()).toContain("await this.label();");

    await field.fill("print");
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain("await this.print();");
    expect(code()).toContain("async print() {");
    await expect
      .element(screen.getByRole("button", { name: /^print Appel HTTP/ }), SOON)
      .toHaveFocus();
    await expect
      .element(screen.getByRole("complementary", { name: "print · Appel HTTP" }))
      .toBeVisible();
  });

  it("says why when the writer fails, and the menu still closes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const screen = await open();
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    // The rows come first, and lack a table here: Si is a part the writer writes at once.
    await menu.getByRole("option", { name: "Si", exact: true }).hover();
    await expect.element(menu.getByRole("region", { name: "Aperçu : Si" })).toBeVisible();
    // Once the menu shows what each kind writes: the part added is the one the writer fails on.
    vi.mocked(elementIndex.editWorkflow).mockImplementationOnce(() => {
      throw new Error("A bug of the writer");
    });
    await userEvent.keyboard("{Enter}");
    await expect
      .element(menu.getByRole("alert"), SOON)
      .toHaveTextContent("Cette modification n'a pas pu s'écrire : faites-la dans la vue Code.");
    await userEvent.keyboard("{Escape}");
    await expect.element(menu).not.toBeInTheDocument();
  });

  it("renames a step, its method and its calls, the drawer kept on it", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    await screen.getByRole("textbox", { name: "Identifiant" }).fill("print");
    await userEvent.keyboard("{Enter}");

    await expect.poll(code, SOON).toContain("await this.print();");
    expect(code()).toContain("async print() {");
    await expect
      .element(screen.getByRole("button", { name: /^print Appel HTTP/ }), SOON)
      .toBeVisible();
    const drawer = screen.getByRole("complementary", { name: "print · Appel HTTP" });
    await expect.element(drawer).toBeVisible();
  });

  it("adds a part once the rename the click left lands, where the menu says", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    await screen.getByRole("textbox", { name: "Identifiant" }).fill("printed_label");
    // The click leaves the field, which renames the step: the end button waits for it.
    await screen
      .getByRole("button", { name: "Ajouter un bloc à la fin du workflow", includeHidden: true })
      .click();
    const menu = screen.getByRole("dialog", { name: "Ajouter à la fin du workflow" });
    const sleep = menu.getByRole("option", { name: "Dormir", exact: true });
    await expect.element(sleep, SOON).not.toHaveAttribute("aria-disabled");
    await sleep.click();

    await expect.element(menu, SOON).not.toBeInTheDocument();
    await expect.poll(code, SOON).toContain('await sleep("1h", { key: "pause" });\n  }');
    expect(code()).toContain("await this.printed_label();");
  });

  it("adds after a part the click that opened the menu renamed", async () => {
    const release = holdFormat();
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    await screen.getByRole("textbox", { name: "Identifiant" }).fill("print");
    // The click leaves the field, which renames the step: the menu opens on it as `label`.
    await screen.getByRole("button", { name: "Ajouter après" }).click();
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    const menu = screen.getByRole("dialog", { name: "Ajouter après label" });
    const sleep = menu.getByRole("option", { name: "Dormir", exact: true });
    // While the rename is on its way, the menu says the part waits for it.
    await expect.element(sleep).toHaveAttribute("aria-disabled", "true");
    await expect
      .element(menu.getByRole("status"))
      .toHaveTextContent("Une modification s'écrit : l'ajout attend qu'elle finisse.");
    release();
    await expect.poll(code, SOON).toContain("await this.print();");
    await expect.element(sleep, SOON).not.toHaveAttribute("aria-disabled");
    await sleep.click();

    await expect.element(menu, SOON).not.toBeInTheDocument();
    await expect
      .poll(code, SOON)
      .toContain('await this.print();\n        await sleep("1h", { key: "pause" });');
  });

  it("keeps the focus on Supprimer when a removal is refused", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    const remove = () => drawer.getByRole("button", { name: "Supprimer", exact: true });

    // Refused: said, and the focus back on Supprimer.
    vi.mocked(elementIndex.editWorkflow).mockImplementationOnce(() => ({
      refused: "Cette partie ne se supprime pas ici.",
    }));
    await remove().click();
    await expect
      .element(drawer.getByRole("alert"), SOON)
      .toHaveTextContent("Cette partie ne se supprime pas ici.");
    await expect.poll(() => document.activeElement).toBe(remove().element());
    expect(code()).toContain("await this.label();");
  });
});

/** The editor at a workflow, in the organigramme. */
const openChart = (path = SHIP_ORDER) => {
  setPreferences({ editorView: "organigram" });
  return renderApp(`/projects/boutique/editor?path=${path}`, { keepPreferences: true });
};

/** The middle of a box, from left to right. */
const middleOf = (box: DOMRect) => box.left + box.width / 2;

describe("the « + » of the organigramme (P8)", () => {
  it("adds between two nodes from the « + » on their wire, and under the last of a frame", async () => {
    const screen = await openChart();
    const between = screen.getByRole("button", {
      name: "Ajouter un bloc après label",
      includeHidden: true,
    });
    await expect.element(between).toBeInTheDocument();
    // Out of sight until the pointer comes, and out of the way of the keyboard and of a screen
    // reader: they have the « + » of the chosen node.
    const plus = () => getComputedStyle(between.element().lastElementChild as Element).opacity;
    expect(plus()).toBe("0");
    expect(between.element().getAttribute("tabindex")).toBe("-1");
    expect(screen.getByRole("button", { name: "Ajouter un bloc après label" }).query()).toBeNull();
    // On the wire between the two nodes, in its middle.
    const above = screen
      .getByRole("button", { name: /^label Appel HTTP/ })
      .element()
      .getBoundingClientRect();
    const below = screen
      .getByRole("button", { name: /^cool_down Dormir/ })
      .element()
      .getBoundingClientRect();
    const gap = between.element().getBoundingClientRect();
    expect(gap.top).toBeGreaterThanOrEqual(above.bottom);
    expect(gap.bottom).toBeLessThanOrEqual(below.top);
    expect(Math.abs(middleOf(gap) - middleOf(above))).toBeLessThan(2);
    await between.hover();
    await expect.poll(plus).toBe("1");
    await between.click();
    await screen
      .getByRole("dialog", { name: "Ajouter après label" })
      .getByRole("option", { name: "Dormir", exact: true })
      .click();
    await expect
      .poll(code, SOON)
      .toContain(
        'await this.label();\n        await sleep("1h", { key: "pause" });\n        await sleep("1h", { key: "cool_down" });',
      );

    // Under the last node of a frame: in it.
    await screen
      .getByRole("button", { name: "Ajouter un bloc après cool_down", includeHidden: true })
      .click();
    await screen
      .getByRole("dialog", { name: "Ajouter après cool_down" })
      .getByRole("option", { name: "Étape de code", exact: true })
      .click();
    await expect
      .poll(code, SOON)
      .toContain(
        'await sleep("1h", { key: "cool_down" });\n        await this.runCode();\n      } catch {',
      );
  });

  it("shows the two « + » of the chosen node, which Tab reaches, and Entrée opens the menu", async () => {
    const screen = await openChart();
    const node = screen.getByRole("button", { name: /^label Appel HTTP/ });
    await node.click();
    const above = screen.getByRole("button", {
      name: "Ajouter un bloc dans Essayer d'Essayer",
    });
    const below = screen.getByRole("button", { name: "Ajouter un bloc après label" });
    for (const plus of [above, below]) {
      await expect.element(plus).toHaveAttribute("tabindex", "0");
      await expect
        .poll(() => getComputedStyle(plus.element().lastElementChild as Element).opacity)
        .toBe("1");
    }
    // The others stay out of the way of the keyboard.
    expect(
      screen
        .getByRole("button", { name: "Ajouter un bloc après cool_down", includeHidden: true })
        .element()
        .getAttribute("tabindex"),
    ).toBe("-1");
    (node.element() as HTMLElement).focus();
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    await expect.element(above).toHaveFocus();
    await userEvent.keyboard("{Tab}{Tab}");
    await expect.element(below).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    const menu = screen.getByRole("dialog", { name: "Ajouter après label" });
    await expect.element(menu.getByRole("combobox", { name: "Filtrer les blocs" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(menu).not.toBeInTheDocument();
    await expect.element(below).toHaveFocus();
  });

  it("adds in a branch with no part from the box in its place, « Sinon » above it", async () => {
    const screen = await openChart();
    const sinon = screen.getByRole("button", { name: /^Ajouter dans Sinon d/ });
    await expect.element(sinon).toMatchTextContent("Ajouter dans Sinon");
    // Where parts are added, the branch says where its first goes rather than « rien ».
    expect(screen.getByText("Sinon : rien").query()).toBeNull();
    await sinon.click();
    await screen
      .getByRole("dialog", { name: /^Ajouter dans Sinon d/ })
      .getByRole("option", { name: "Étape de code", exact: true })
      .click();
    await expect.poll(code, SOON).toMatch(/\} else \{\n\s+await this\.runCode\(\);\n\s+\}/);
  });

  it("adds in a workflow with no part from the box in its place, named with its words", async () => {
    served.chargeOrder = CHARGE.replace("    await this.charge();\n", "");
    const screen = await openChart(CHARGE_ORDER);
    const add = screen.getByRole("button", { name: "Ajouter un bloc au début du workflow" });
    await expect.element(add).toMatchTextContent("Ajouter un bloc");
    await add.click();
    await screen
      .getByRole("dialog", { name: "Ajouter au début du workflow" })
      .getByRole("option", { name: "Étape de code", exact: true })
      .click();
    await expect
      .poll(code, SOON)
      .toMatch(/async run\(input: \{ order_id: string \}\) \{\n\s+await this\.runCode\(\);\n\s+\}/);
  });

  it("offers no « + » after a Rendre or an Échouer, nor in what undoes a step", async () => {
    const screen = await openChart(REFUND_ORDER);
    await expect
      .element(
        screen.getByRole("button", {
          name: "Ajouter un bloc à la fin du workflow",
          includeHidden: true,
        }),
      )
      .toBeInTheDocument();
    for (const name of ["Ajouter un bloc après Rendre", "Ajouter un bloc après 404"]) {
      expect(screen.getByRole("button", { name, includeHidden: true }).query()).toBeNull();
    }
    await screen.getByRole("button", { name: /^Pour défaire : cancelRefund/ }).click();
    await expect.element(screen.getByRole("group", { name: "Pour défaire" })).toBeVisible();
    expect(
      screen
        .getByRole("button", { name: "Ajouter un bloc après cancelRefund", includeHidden: true })
        .query(),
    ).toBeNull();
  });

  it("has no « + » on a protected branch", async () => {
    worker.use(
      getListProjectsMockHandler({
        projects: [
          {
            ...project,
            environments: project.environments.map((environment) =>
              environment.name === "Production"
                ? { ...environment, branch: "main", protected: true }
                : environment,
            ),
          },
        ],
      }),
    );
    const screen = await openChart();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    await expect.element(drawer.getByText(/^Lecture seule : branche protégée/)).toBeVisible();
    await expect.element(screen.getByText("Sinon : rien")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Ajouter un bloc", includeHidden: true }).query(),
    ).toBeNull();
    expect(screen.getByRole("button", { name: /^Ajouter dans/ }).query()).toBeNull();
  });
});
