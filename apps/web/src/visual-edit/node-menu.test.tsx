// The menu of a right click on a part of the pile or the organigramme (#473): open, rename, see in
// the code, delete. The fake API and the texts it serves: fixtures.tsx.
import "../styles.css";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { getPreferences, setPreferences } from "#src/lib/preferences";
import { renderApp } from "#src/testing";
import { SHIP_ORDER, SOON, code, open, pause } from "#src/visual-edit/fixtures";

const menuItems = () =>
  page
    .getByRole("menu", { name: "Actions sur cool_down" })
    .getByRole("menuitem")
    .elements()
    .map((item) => item.textContent);

describe("the menu of a right click on a part", () => {
  it("offers to open, rename, see in the code and delete a part of the pile", async () => {
    const screen = await open();
    const row = screen.getByRole("button", { name: /^cool_down Dormir/ });
    await row.click({ button: "right" });

    await expect.element(page.getByRole("menu", { name: "Actions sur cool_down" })).toBeVisible();
    expect(menuItems()).toEqual([
      "Ouvrir",
      "Renommer",
      "Voir dans le code",
      "Mettre dans un bloc",
      "Sortir du bloc",
      "Supprimer",
    ]);
    // The menu does not choose the part: its drawer opens only from an item.
    expect(screen.getByRole("complementary").query()).toBeNull();

    await page.getByRole("menuitem", { name: "Ouvrir" }).click();
    await expect
      .element(screen.getByRole("complementary", { name: "cool_down · Dormir" }))
      .toBeVisible();
  });

  it("opens the drawer on its name to rename it", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^cool_down Dormir/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Renommer" }).click();

    const drawer = screen.getByRole("complementary", { name: "cool_down · Dormir" });
    const name = drawer.getByRole("textbox", { name: "Identifiant" });
    await expect.poll(() => document.activeElement).toBe(name.element());
    await userEvent.keyboard("pause{Enter}");
    await expect.poll(code, SOON).toContain('key: "pause"');
  });

  it("opens the drawer on the question of its deletion, which still asks first", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Supprimer" }).click();

    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    const asked = drawer.getByRole("group", { name: "Supprimer ce nœud" });
    await expect.element(asked).toBeVisible();
    // On its safe answer: nothing is deleted by a second Entrée.
    await expect
      .poll(() => document.activeElement)
      .toBe(asked.getByRole("button", { name: "Annuler" }).element());
    expect(code()).toContain("this.label()");

    await asked.getByRole("button", { name: "Oui, supprimer" }).click();
    await expect.poll(code, SOON).not.toContain("this.label()");
  });

  it("goes to the line of the part in the code", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^cool_down Dormir/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Voir dans le code" }).click();

    await expect.element(screen.getByText("Ln 10, Col 1")).toBeVisible();
    expect(getPreferences().editorView).toBe("code");
  });

  it("opens on a node of the organigramme, and not beside the nodes", async () => {
    setPreferences({ editorView: "organigram" });
    const screen = await renderApp(`/projects/boutique/editor?path=${SHIP_ORDER}`, {
      keepPreferences: true,
    });
    const chart = screen.getByRole("group", { name: "Organigramme de ship-order" });
    await expect.element(chart).toBeVisible();

    // Beside the nodes, on the canvas itself.
    const box = chart.element().getBoundingClientRect();
    chart.element().dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: box.left + 4,
        clientY: box.top + 4,
      }),
    );
    await pause(100);
    expect(page.getByRole("menu").query()).toBeNull();

    await screen.getByRole("button", { name: /cool_down Dormir/ }).click({ button: "right" });
    await expect.element(page.getByRole("menu", { name: "Actions sur cool_down" })).toBeVisible();
    expect(menuItems()).toEqual([
      "Ouvrir",
      "Renommer",
      "Voir dans le code",
      "Mettre dans un bloc",
      "Sortir du bloc",
      "Supprimer",
    ]);
    await page.getByRole("menuitem", { name: "Ouvrir" }).click();
    await expect
      .element(screen.getByRole("complementary", { name: "cool_down · Dormir" }))
      .toBeVisible();
  });
});
