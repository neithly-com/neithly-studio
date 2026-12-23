// The drawer of a part writes its settings and its fields in the code.
// The fake API and the texts it serves: fixtures.tsx.
import "../styles.css";
import * as elementIndex from "@repo/element-index";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { getPreferences } from "#src/lib/preferences";
import { openProblems, renderApp } from "#src/testing";
import {
  COUNT_CODE,
  COUNT_ORDER,
  REFUND_ORDER,
  SHIP_ORDER,
  SOON,
  TEXT,
  UNTIDY,
  asCode,
  code,
  formatStatus,
  formats,
  holdFormat,
  open,
  saves,
  served,
} from "#src/visual-edit/fixtures";

// The writer as it is, each of its functions a spy: a test makes it throw once.
vi.mock("@repo/element-index", { spy: true });

describe("the drawer writes the settings of a part in the code", () => {
  it("writes the attempts of a step in its decorator, reads it again, and saves the draft", async () => {
    served.shipOrder = asCode(TEXT);
    const screen = await open();
    await screen.getByRole("button", { name: /^label Étape de code/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Étape de code" });
    const attempts = drawer.getByRole("textbox", { name: "Essais" });
    await expect.element(attempts).toHaveValue("3");

    await attempts.fill("5");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => formats.at(-1), SOON).toContain("@Step({ attempts: 5 })");
    // The pile reads the code again, and the drawer stays on its part.
    await expect
      .element(screen.getByRole("button", { name: /^label Étape de code .*5 essais$/ }), SOON)
      .toBeVisible();
    await expect.element(drawer.getByRole("textbox", { name: "Essais" })).toHaveValue("5");
    // As the formatter left it, not as the writer wrote it.
    expect(code()).toContain("@Step({ attempts: 5 })");
    expect(code()).toContain("// formatted");
    // The field the edit was typed in keeps the focus.
    expect(document.activeElement).toBe(attempts.element());
    // As typing does: saved as a draft a moment later.
    await expect.poll(() => saves.at(-1), SOON).toContain("@Step({ attempts: 5 })");
  });

  it("writes the documentation of a step as comments above its call, in the code (#515)", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    const documentation = drawer.getByRole("textbox", { name: "Documentation" });
    await expect.element(documentation).toHaveValue("");

    await documentation.fill("Imprime l'étiquette.\nUne seule fois.");
    await userEvent.tab();

    await expect.poll(() => formats.at(-1), SOON).toContain("// Imprime l'étiquette.\n");
    expect(formats.at(-1)).toContain("// Une seule fois.");
    await expect
      .element(drawer.getByRole("textbox", { name: "Documentation" }), SOON)
      .toHaveValue("Imprime l'étiquette.\nUne seule fois.");
  });

  it("says why an edit cannot be made, and leaves the code as it was", async () => {
    served.shipOrder = asCode(TEXT);
    const screen = await open();
    await screen.getByRole("button", { name: /^label Étape de code/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Étape de code" });

    const attempts = drawer.getByRole("textbox", { name: "Essais" });
    await attempts.fill("0");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(drawer.getByRole("alert"), SOON)
      .toHaveTextContent("Le nombre d'essais est un entier, au moins 1.");
    // Said to whoever is in the field.
    await expect.element(attempts).toHaveAttribute("aria-invalid", "true");
    expect(attempts.element().getAttribute("aria-describedby")).toContain(
      drawer.getByRole("alert").element().id,
    );
    expect(formats).toEqual([]);
    expect(code()).toContain("@Step({ attempts: 3 })");
  });

  it("lays the choice of what a failure does across the drawer, as Form / Code is (PDF p. 18)", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    const choice = drawer.getByRole("group", { name: "Si l'étape échoue encore" });
    await expect.element(choice).toBeVisible();

    // As wide as the column of the settings it is in, not the width of its two options.
    const column = choice.element().parentElement!;
    expect(choice.element().getBoundingClientRect().width).toBeCloseTo(column.clientWidth, 0);
  });

  it("goes on with a value when the step fails, which a field then sets", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });

    await drawer.getByRole("button", { name: "Continuer avec une valeur" }).click();
    await expect
      .poll(code, SOON)
      .toContain('@Step({ attempts: 3, onFailure: { action: "skip", value: null } })');
    const value = drawer.getByRole("textbox", { name: "Valeur avec laquelle le run continue" });
    await expect.element(value).toHaveValue("null");
    await value.fill("[]");
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain('onFailure: { action: "skip", value: [] }');
    await expect
      .element(
        screen.getByRole("button", { name: /si l'étape échoue, continuer avec \[\]$/ }),
        SOON,
      )
      .toBeVisible();
  });

  it("changes a sleep, a failure and a rollback, the drawer kept on a part with no key", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^cool_down Dormir/ }).click();
    await screen.getByRole("textbox", { name: "Durée" }).fill("2h");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(screen.getByRole("button", { name: /^cool_down Dormir 2h$/ }), SOON)
      .toBeVisible();

    await screen.getByRole("button", { name: /^Alors Échouer 400/ }).click();
    const failure = screen.getByRole("complementary", { name: "400 · Échouer" });
    await failure.getByRole("textbox", { name: "Message" }).fill("Gone");
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain('throw new WorkflowError(400, "Gone");');
    await expect.element(failure.getByRole("textbox", { name: "Message" })).toHaveValue("Gone");

    await screen.getByRole("button", { name: /^Défaire ce bloc/ }).click();
    await screen.getByRole("button", { name: "Tout le run" }).click();
    await expect.poll(code, SOON).toContain('await rollback({ scope: "run" });');
    await expect
      .element(screen.getByRole("complementary", { name: "Défaire tout le run · Défaire" }), SOON)
      .toBeVisible();
  });

  it("writes the change as written when the formatter cannot be had", async () => {
    served.formatter = "down";
    const screen = await open();
    await screen.getByRole("button", { name: /^cool_down Dormir/ }).click();
    await screen.getByRole("textbox", { name: "Durée" }).fill("30m");
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain('await sleep("30m", { key: "cool_down" });');
    expect(code()).not.toContain("// formatted");
    // A formatter that cannot be had says nothing.
    expect(formatStatus().textContent).toBe("");
    expect(screen.getByRole("complementary").element().textContent).not.toContain(
      "Écrit sans mise en forme",
    );
    // Its save landed: left waiting, the pane gone would send it in the test after.
    await expect.poll(() => saves.at(-1), SOON).toContain('sleep("30m"');
  });

  it("writes the change as written when the file does not format, and says why", async () => {
    served.formatter = "invalid";
    const screen = await open();
    await screen.getByRole("button", { name: /^cool_down Dormir/ }).click();
    const drawer = screen.getByRole("complementary", { name: "cool_down · Dormir" });
    // Where it is said is in the page before it, above the tabs, empty and drawn: a screen reader
    // reads it as it comes. The drawer has no region of its own.
    const region = formatStatus();
    expect(region.textContent).toBe("");
    expect(getComputedStyle(region).display).not.toBe("none");
    expect(drawer.getByRole("status").query()).toBeNull();
    await drawer.getByRole("textbox", { name: "Durée" }).fill("30m");
    await userEvent.keyboard("{Enter}");

    await expect.poll(code, SOON).toContain('await sleep("30m", { key: "cool_down" });');
    expect(code()).not.toContain("// formatted");
    const said = "Écrit sans mise en forme. Ce code ne se formate pas : Unexpected token.";
    await expect.poll(() => region.textContent, SOON).toBe(said);
    // Said and shown by the region above the tabs, the drawer open under it; not twice.
    const shownAbove = () => region.firstElementChild!.getBoundingClientRect().width > 1;
    expect(shownAbove()).toBe(true);
    expect(drawer.element().textContent).not.toContain("Écrit sans mise en forme");
    expect(drawer.getByRole("alert").query()).toBeNull();
    // From one tab or view to another, the region keeps its text and its place: nothing is said
    // again, and the tabs do not move.
    const tabs = screen.getByRole("tablist", { name: "Nœuds du workflow" }).element();
    const top = tabs.getBoundingClientRect().top;
    const changes: MutationRecord[] = [];
    const observer = new MutationObserver((records) => changes.push(...records));
    observer.observe(region, { childList: true, characterData: true, subtree: true });
    for (const name of ["Réglages", "Étapes", "Documentation", "Étapes"]) {
      const tab = screen.getByRole("tab", { name });
      await tab.click();
      await expect.element(tab).toHaveAttribute("aria-selected", "true");
      expect(shownAbove(), name).toBe(true);
      expect(tabs.getBoundingClientRect().top, name).toBe(top);
    }
    await screen.getByRole("button", { name: "Code", exact: true }).click();
    await expect.poll(() => document.querySelector(".cm-content")?.checkVisibility()).toBe(true);
    expect(shownAbove()).toBe(true);
    expect(tabs.getBoundingClientRect().top).toBe(top);
    observer.disconnect();
    expect(changes.map((change) => change.type)).toEqual([]);
    expect(region.textContent).toBe(said);
    await expect.poll(() => saves.at(-1), SOON).toContain('sleep("30m"');
  });

  it("says why when the writer fails, and lets the field be used again", async () => {
    served.shipOrder = asCode(TEXT);
    const failed = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(elementIndex.editWorkflow).mockImplementationOnce(() => {
      throw new Error("A bug of the writer");
    });
    const screen = await open();
    await screen.getByRole("button", { name: /^label Étape de code/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Étape de code" });
    const attempts = drawer.getByRole("textbox", { name: "Essais" });
    await attempts.fill("5");
    await userEvent.keyboard("{Enter}");

    await expect
      .element(drawer.getByRole("alert"), SOON)
      .toHaveTextContent("Cette modification n'a pas pu s'écrire : faites-la dans la vue Code.");
    expect(failed).toHaveBeenCalled();
    expect(code()).toContain("@Step({ attempts: 3 })");
    await expect.element(attempts).not.toHaveAttribute("readonly");
    // Written once the writer works again.
    await attempts.fill("6");
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain("@Step({ attempts: 6 })");
  });

  it("is taken back by Ctrl Z in the code, as one step", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^cool_down Dormir/ }).click();
    await screen.getByRole("textbox", { name: "Durée" }).fill("2h");
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain('sleep("2h"');

    await screen.getByRole("button", { name: "Code", exact: true }).click();
    await userEvent.click(document.querySelector(".cm-content")!);
    await userEvent.keyboard("{Control>}z{/Control}");
    await expect.poll(code, SOON).toContain('sleep("1h"');
  });
});

describe("an event the decorator of a workflow does not declare", () => {
  // The page of the events and the flow drew it as nobody's, and only the home of the editor said
  // why (test of 2026-12-15, K21).
  it("is said above the file, and added to the list from there (K21)", async () => {
    const screen = await renderApp(`/projects/boutique/editor?path=${SHIP_ORDER}`);
    const list = await openProblems(screen);
    const said = list.getByText(
      "Le code de ship-order émet shipping.failed, que son décorateur ne déclare pas dans emits.",
    );
    await expect.element(said).toBeVisible();
    await list.getByRole("button", { name: "Ajouter à emits" }).click();
    await expect.element(said).not.toBeInTheDocument();
    await expect
      .poll(() => saves.at(-1))
      .toContain(
        '@Workflow({ slug: "ship-order", trigger: { type: "manual" }, emits: ["shipping.failed"] })',
      );
  });
});

describe("the fields of the drawer", () => {
  it("writes a field when it is left, and a choice clicked meanwhile after it", async () => {
    served.shipOrder = asCode(TEXT);
    const release = holdFormat();
    const screen = await open();
    await screen.getByRole("button", { name: /^label Étape de code/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Étape de code" });
    await drawer.getByRole("textbox", { name: "Essais" }).fill("5");
    // The click leaves the field, which writes it, then asks for the choice.
    await drawer.getByRole("button", { name: "Continuer avec une valeur" }).click();
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    // A removal waits for it.
    const remove = drawer.getByRole("button", { name: "Supprimer" });
    await expect.element(remove).toBeDisabled();
    release();

    await expect
      .poll(code, SOON)
      .toContain('@Step({ attempts: 5, onFailure: { action: "skip", value: null } })');
    expect(drawer.getByRole("alert").query()).toBeNull();
    await expect.element(remove).not.toBeDisabled();
  });

  it("writes a choice clicked meanwhile in a file the formatter changes above and below it", async () => {
    served.shipOrder = asCode(UNTIDY);
    const release = holdFormat();
    const screen = await open();
    await screen.getByRole("button", { name: /^label Étape de code/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Étape de code" });
    await drawer.getByRole("textbox", { name: "Essais" }).fill("5");
    await drawer.getByRole("button", { name: "Continuer avec une valeur" }).click();
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    release();

    // The step is found again in the formatted text, its offset gone with what changed around it.
    await expect
      .poll(code, SOON)
      .toContain('@Step({ attempts: 5, onFailure: { action: "skip", value: null } })');
    expect(code()).toContain(
      'import { emit, group, rollback, sleep, Step } from "@repo/workflow";',
    );
    expect(drawer.getByRole("alert").query()).toBeNull();
  });

  it("keeps a choice shown until the code reads it: it never flips back", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^Défaire ce bloc/ }).click();
    const drawer = screen.getByRole("complementary", { name: "Défaire ce bloc · Défaire" });
    const block = drawer.getByRole("button", { name: "Ce bloc" }).element();
    const pressed: (string | null)[] = [];
    const observer = new MutationObserver(() => pressed.push(block.getAttribute("aria-pressed")));
    observer.observe(block, { attributes: true, attributeFilter: ["aria-pressed"] });
    await drawer.getByRole("button", { name: "Tout le run" }).click();

    await expect.poll(code, SOON).toContain('await rollback({ scope: "run" });');
    await expect
      .element(screen.getByRole("complementary", { name: "Défaire tout le run · Défaire" }), SOON)
      .toBeVisible();
    observer.disconnect();
    expect(pressed).toEqual(["false"]);
  });

  it("draws a choice as wide as its options, not as the drawer", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^Défaire ce bloc/ }).click();
    const drawer = screen.getByRole("complementary", { name: "Défaire ce bloc · Défaire" });
    const choice = drawer.getByRole("group", { name: "Portée" }).element();
    const options = [...choice.querySelectorAll("button")].reduce(
      (width, option) => width + option.getBoundingClientRect().width,
      0,
    );
    expect(choice.getBoundingClientRect().width).toBeLessThan(options + 8);
  });

  it("takes a choice once while it is written: a second click asks for nothing", async () => {
    const release = holdFormat();
    const screen = await open();
    await screen.getByRole("button", { name: /^Défaire ce bloc/ }).click();
    const drawer = screen.getByRole("complementary", { name: "Défaire ce bloc · Défaire" });
    const run = drawer.getByRole("button", { name: "Tout le run" });
    await run.click();
    // Shown at once.
    await expect.element(run).toHaveAttribute("aria-pressed", "true");
    await drawer.getByRole("button", { name: "Ce bloc" }).click();
    await run.click();
    release();

    await expect.poll(code, SOON).toContain('await rollback({ scope: "run" });');
    expect(served.formatRequests).toBe(1);
    await expect
      .element(screen.getByRole("complementary", { name: "Défaire tout le run · Défaire" }), SOON)
      .toBeVisible();
    expect(screen.getByRole("alert").query()).toBeNull();
  });

  it("starts afresh on another part: what was typed for one never shows for the other", async () => {
    const screen = await open(REFUND_ORDER);
    await screen.getByRole("button", { name: /^check Étape de code/ }).click();
    const check = screen.getByRole("complementary", { name: "check · Étape de code" });
    await check.getByRole("textbox", { name: "Essais" }).fill("5");
    // Leaving the field for the other part writes the first one.
    await screen.getByRole("button", { name: /^notify Étape de code/ }).click();

    const notify = screen.getByRole("complementary", { name: "notify · Étape de code" });
    await expect.element(notify.getByRole("textbox", { name: "Essais" })).toHaveValue("");
    await expect.poll(code, SOON).toContain("@Step({ attempts: 5 })\n  async check() {}");
    // Its field, left, writes nothing.
    await notify.getByRole("textbox", { name: "Essais" }).click();
    await notify.getByRole("textbox", { name: "Identifiant" }).click();
    expect(code()).toContain("@Step()\n  async notify() {}");
    expect(notify.getByRole("alert").query()).toBeNull();
  });

  it("puts a field back on Échap, and closes the drawer on the next", async () => {
    served.shipOrder = asCode(TEXT);
    const screen = await open();
    await screen.getByRole("button", { name: /^label Étape de code/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Étape de code" });
    const attempts = drawer.getByRole("textbox", { name: "Essais" });
    await attempts.fill("9");
    await userEvent.keyboard("{Escape}");
    await expect.element(attempts).toHaveValue("3");
    await expect.element(drawer).toBeVisible();

    await userEvent.keyboard("{Escape}");
    await expect.element(drawer).not.toBeInTheDocument();
    expect(served.formatRequests).toBe(0);
    expect(code()).toContain("@Step({ attempts: 3 })");
  });

  it("shows a setting written as code, which a value then replaces", async () => {
    const screen = await open(REFUND_ORDER);
    await screen.getByRole("button", { name: /^refund Étape de code/ }).click();
    const refund = screen.getByRole("complementary", { name: "refund · Étape de code" });
    const attempts = refund.getByRole("textbox", { name: "Essais" });
    // The code is said, not offered to edit: what is typed is a value of its own.
    await expect.element(attempts).toHaveValue("");
    await expect
      .element(attempts)
      .toHaveAccessibleDescription(/^Écrit en code : MAX\. Une valeur ici le remplace\./);
    // Left empty, it writes nothing.
    await attempts.click();
    await refund.getByRole("textbox", { name: "Identifiant" }).click();
    expect(served.formatRequests).toBe(0);

    await screen.getByRole("button", { name: /^shipped Attendre/ }).click();
    const wait = screen.getByRole("complementary", { name: "shipped · Attendre" });
    const timeout = wait.getByRole("textbox", { name: "Délai" });
    await expect.element(timeout).toHaveValue("");
    await expect.element(timeout).toHaveAccessibleDescription(/^Écrit en code : 60000\./);
    await expect.element(timeout).not.toHaveAttribute("placeholder");
    // It does not wait without end: no « Vide : … » for a setting the code gives.
    await expect.element(timeout).not.toHaveAccessibleDescription(/Vide/);
    await timeout.fill("2m");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(code, SOON)
      .toContain('await waitFor(orderShippedEvent, { key: "shipped", timeout: "2m" });');
  });

  it("changes the code of a failure and keeps its message written as a template", async () => {
    const screen = await open(REFUND_ORDER);
    await screen.getByRole("button", { name: /^Alors Échouer 404/ }).click();
    const failure = screen.getByRole("complementary", { name: "404 · Échouer" });
    const message = failure.getByRole("textbox", { name: "Message" });
    // The template is said, not put in the field: an edit of it would write it as a text.
    await expect.element(message).toHaveValue("");
    await expect
      .element(message)
      .toHaveAccessibleDescription(
        "Écrit en code : `Order ${input.order_id} not found`. Une valeur ici le remplace.",
      );
    await failure.getByRole("textbox", { name: "Code" }).fill("410");
    await userEvent.keyboard("{Enter}");

    await expect
      .poll(code, SOON)
      .toContain("throw new WorkflowError(410, `Order ${input.order_id} not found`);");
    // A message typed replaces it with a text of its own.
    await screen
      .getByRole("complementary", { name: "410 · Échouer" })
      .getByRole("textbox", { name: "Message" })
      .fill("Unknown order");
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain('throw new WorkflowError(410, "Unknown order");');
  });

  it("sets what undoes a step in its own decorator, with neither adding nor removing", async () => {
    const screen = await open(REFUND_ORDER);
    await screen.getByRole("button", { name: "Déplier Pour défaire : cancelRefund" }).click();
    await screen.getByRole("button", { name: /^cancelRefund Étape de code/ }).click();
    const drawer = screen.getByRole("complementary", { name: "cancelRefund · Étape de code" });
    await expect.element(drawer.getByRole("textbox", { name: "Essais" })).toHaveValue("5");
    expect(drawer.getByRole("button", { name: "Ajouter après" }).query()).toBeNull();
    expect(drawer.getByRole("button", { name: "Supprimer" }).query()).toBeNull();

    await drawer.getByRole("textbox", { name: "Essais" }).fill("9");
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain("@Step({ attempts: 9 })\n  async cancelRefund()");
    // The step it undoes is as it was.
    expect(code()).toContain('@Step({ attempts: MAX, undo: "cancelRefund" })');
  });
});

describe("the specialised fields of the drawer (P15)", () => {
  it("shows a duration as a number and its unit, and writes the unit picked at once", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^cool_down Dormir/ }).click();
    const drawer = screen.getByRole("complementary", { name: "cool_down · Dormir" });
    const number = drawer.getByRole("textbox", { name: "Durée" });
    const unit = drawer.getByRole("combobox", { name: "Durée : unité" });
    await expect.element(number).toHaveValue("1");
    await expect.element(unit).toHaveValue("h");
    // The units as French names them.
    const units = [...(unit.element() as HTMLSelectElement).options].map((option) => option.text);
    expect(units).toEqual(["ms", "s", "min", "h", "j"]);

    await unit.selectOptions("min");
    await expect.poll(code, SOON).toContain('await sleep("1m", { key: "cool_down" });');
    expect(formats).toHaveLength(1);

    // A decimal written as French writes it, in the unit shown.
    await number.fill("1,5");
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain('await sleep("1.5m", { key: "cool_down" });');
    await expect.element(number).toHaveValue("1.5");
    await expect.element(unit).toHaveValue("m");
  });

  it("offers the unit of what applies when the code says nothing, and writes a delay in it", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    const backoff = drawer.getByRole("textbox", { name: "Délai entre les essais" });
    await expect.element(backoff).toHaveValue("");
    await expect.element(backoff).toHaveAttribute("placeholder", "1");
    await expect
      .element(drawer.getByRole("combobox", { name: "Délai entre les essais : unité" }))
      .toHaveValue("s");
    await backoff.fill("3");
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain('@Step({ attempts: 3, backoff: "3s" })');
  });

  it("says why a duration is refused, and puts its number and its unit back on Échap", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^cool_down Dormir/ }).click();
    const drawer = screen.getByRole("complementary", { name: "cool_down · Dormir" });
    const number = drawer.getByRole("textbox", { name: "Durée" });
    const unit = drawer.getByRole("combobox", { name: "Durée : unité" });
    await number.fill("bientôt");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(drawer.getByRole("alert"), SOON)
      .toHaveTextContent("Une durée s'écrit 500ms, 5s, 10m, 2h ou 7d.");
    await expect.element(number).toHaveAttribute("aria-invalid", "true");
    expect(number.element().getAttribute("aria-describedby")).toContain(
      drawer.getByRole("alert").element().id,
    );
    expect(formats).toEqual([]);

    await userEvent.keyboard("{Escape}");
    await expect.element(number).toHaveValue("1");
    expect(drawer.getByRole("alert").query()).toBeNull();
    // A unit moved to with the keys, not written yet.
    (unit.element() as HTMLSelectElement).focus();
    await userEvent.keyboard("{ArrowUp}");
    await expect.element(unit).toHaveValue("m");
    await userEvent.keyboard("{Escape}");
    await expect.element(unit).toHaveValue("h");
    await expect.element(drawer).toBeVisible();
    // The next Échap closes the drawer.
    await userEvent.keyboard("{Escape}");
    await expect.element(drawer).not.toBeInTheDocument();
    expect(served.formatRequests).toBe(0);
  });

  it("shows a duration the engine would not read as it is, in a field of text", async () => {
    served.shipOrder = TEXT.replace('sleep("1h"', 'sleep("1 hour"');
    const screen = await open();
    await screen.getByRole("button", { name: /^cool_down Dormir/ }).click();
    const drawer = screen.getByRole("complementary", { name: "cool_down · Dormir" });
    await expect.element(drawer.getByRole("textbox", { name: "Durée" })).toHaveValue("1 hour");
    expect(drawer.getByRole("combobox", { name: "Durée : unité" }).query()).toBeNull();
  });

  it("adds and takes off an attempt with + and −, written at once", async () => {
    served.shipOrder = asCode(TEXT);
    const screen = await open();
    await screen.getByRole("button", { name: /^label Étape de code/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Étape de code" });
    const attempts = drawer.getByRole("textbox", { name: "Essais" });
    await drawer.getByRole("button", { name: "Un essai de plus" }).click();
    await expect.poll(code, SOON).toContain("@Step({ attempts: 4 })");
    await expect.element(attempts).toHaveValue("4");
    await drawer.getByRole("button", { name: "Un essai de moins" }).click();
    await expect.poll(code, SOON).toContain("@Step({ attempts: 3 })");
    await expect.element(attempts).toHaveValue("3");
    expect(formats).toHaveLength(2);
  });

  it("takes no attempt below one, and moves no attempts written as code", async () => {
    const screen = await open(REFUND_ORDER);
    await screen.getByRole("button", { name: /^check Étape de code/ }).click();
    const check = screen.getByRole("complementary", { name: "check · Étape de code" });
    // None written: one applies, the least there is.
    await expect.element(check.getByRole("button", { name: "Un essai de moins" })).toBeDisabled();
    await check.getByRole("button", { name: "Un essai de plus" }).click();
    await expect.poll(code, SOON).toContain("@Step({ attempts: 2 })\n  async check()");

    await screen.getByRole("button", { name: /^refund Étape de code/ }).click();
    const refund = screen.getByRole("complementary", { name: "refund · Étape de code" });
    await expect.element(refund.getByRole("button", { name: "Un essai de plus" })).toBeDisabled();
    await expect.element(refund.getByRole("button", { name: "Un essai de moins" })).toBeDisabled();
    expect(code()).toContain('@Step({ attempts: MAX, undo: "cancelRefund" })');
  });

  it("shows the method of a call in its colour, as it is picked", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    const method = drawer.getByRole("combobox", { name: "Méthode" });
    const text = getComputedStyle(drawer.element()).color;
    const colour = () => getComputedStyle(method.element()).color;
    const post = colour();
    expect(post).not.toBe(text);
    await method.selectOptions("GET");
    await expect.poll(colour, SOON).not.toBe(post);
    expect(colour()).not.toBe(text);
    // Its write landed: left waiting, it would land in the test after.
    await expect.poll(() => formats.at(-1), SOON).toContain('method: "GET"');
  });
});

describe("the code of a block of code in its drawer", () => {
  it("shows its code in colour, and writes it in its place at the indentation of its block", async () => {
    const screen = await open(COUNT_ORDER);
    await screen.getByRole("button", { name: /^Code let total = 0;/ }).click();
    const drawer = screen.getByRole("complementary", { name: "Code · Code" });
    const field = drawer.getByRole("textbox", { name: "Code" });
    await expect.element(field).toHaveValue(COUNT_CODE);
    // In the colours of the editor, behind the field.
    await expect
      .poll(() => field.element().previousElementSibling?.querySelectorAll("span[style]").length)
      .toBeGreaterThan(3);

    // Entrée starts a line: nothing is written.
    await field.click();
    await userEvent.keyboard("{Control>}{End}{/Control}{Enter}total *= 2;");
    expect(formats).toEqual([]);
    await expect.element(field).toHaveValue(`${COUNT_CODE}\ntotal *= 2;`);
    // Ctrl Entrée writes it, its lines at the indentation of the block.
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain("      total += item.quantity;\n    }\n    total *= 2;\n    await this.report();");
    // Read again, the drawer stays on it, and the field keeps the focus.
    await expect.poll(code, SOON).toContain("    total *= 2;\n    await this.report();");
    await expect.element(field).toHaveValue(`${COUNT_CODE}\ntotal *= 2;`);
    expect(document.activeElement).toBe(field.element());
  });

  it("opens its code in the editor, on the line of the block", async () => {
    const screen = await open(COUNT_ORDER);
    await screen.getByRole("button", { name: /^Code let total = 0;/ }).click();
    const drawer = screen.getByRole("complementary", { name: "Code · Code" });
    await drawer.getByRole("button", { name: "Ouvrir dans l'éditeur" }).click();
    await expect.element(screen.getByText(/^Ln \d+, Col 1$/)).toBeVisible();
    expect(getPreferences().editorView).toBe("code");
  });

  it("refuses code that would leave its block, says why, and puts the code back on Échap", async () => {
    const screen = await open(COUNT_ORDER);
    await screen.getByRole("button", { name: /^Code let total = 0;/ }).click();
    const drawer = screen.getByRole("complementary", { name: "Code · Code" });
    const field = drawer.getByRole("textbox", { name: "Code" });
    await expect.element(field).toHaveValue(COUNT_CODE);

    await field.fill("let total = 0;\n}\nfunction more() {");
    // Leaving the field writes it, as Ctrl Entrée does.
    (field.element() as HTMLElement).blur();
    await expect
      .element(drawer.getByRole("alert"), SOON)
      .toHaveTextContent(
        "Ce code sort de son bloc (une accolade le ferme) : écrivez-le dans la vue Code.",
      );
    await expect.element(field).toHaveAttribute("aria-invalid", "true");
    expect(formats).toEqual([]);
    // The first Échap puts the code back, the next closes the drawer.
    await field.click();
    await userEvent.keyboard("{Escape}");
    await expect.element(field).toHaveValue(COUNT_CODE);
    await expect.element(drawer.getByRole("alert")).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect.element(drawer).not.toBeInTheDocument();
  });
});
