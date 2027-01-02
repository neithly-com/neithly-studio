// The first column of « Nouvelle table » (V3-nouvel-element): it opens with one column already
// there, and left as it is, that column is no column.
import "./styles.css";
import { describe, expect, it } from "vitest";

import { SOON, batches, editor, fromMenu } from "#src/new-elements-harness";
import { renderApp } from "#src/testing";

describe("the first column of a new table", () => {
  it("opens with one column already there, the name of the table focused, and creates a table with only its key and its date", async () => {
    const screen = await renderApp(editor);
    await fromMenu(screen, "Nouvelle table…");
    const dialog = screen.getByRole("dialog", { name: "Nouvelle table" });
    const columns = dialog.getByRole("group", { name: "Colonnes" });
    await expect.element(dialog.getByRole("textbox", { name: "Nom" })).toHaveFocus();
    await expect
      .element(columns)
      .toMatchTextContent(/id\s*uuid · clé\s*Colonne 1\s*texte\s*created_at/);
    await expect
      .element(columns.getByRole("textbox", { name: "Nom de la colonne 1" }))
      .toHaveValue("");

    // Left as it is, the column is no column: it is neither refused nor written.
    await dialog.getByRole("textbox", { name: "Nom" }).fill("shipments");
    await dialog.getByRole("button", { name: "Créer" }).click();

    await expect.poll(() => batches.length, SOON).toBe(1);
    const [table] = batches[0]!.map((draft) => draft.content);
    expect(table).toContain('export const shipmentsTable = snakeCase.table("shipments", {');
    expect(table).not.toContain("text()");
  });

  it("still refuses the first column once it is touched and has no name", async () => {
    const screen = await renderApp(editor);
    await fromMenu(screen, "Nouvelle table…");
    const dialog = screen.getByRole("dialog", { name: "Nouvelle table" });
    await dialog.getByRole("textbox", { name: "Nom" }).fill("shipments");
    const columns = dialog.getByRole("group", { name: "Colonnes" });
    await columns.getByRole("combobox", { name: "Type de la colonne 1" }).selectOptions("uuid");
    await dialog.getByRole("button", { name: "Créer" }).click();

    await expect
      .element(dialog.getByRole("alert"), SOON)
      .toHaveTextContent("La colonne 1 n'a pas de nom.");
    expect(batches).toEqual([]);
  });

  it("names the place the list shows when an untouched first column is left out", async () => {
    const screen = await renderApp(editor);
    await fromMenu(screen, "Nouvelle table…");
    const dialog = screen.getByRole("dialog", { name: "Nouvelle table" });
    await dialog.getByRole("textbox", { name: "Nom" }).fill("shipments");
    const columns = dialog.getByRole("group", { name: "Colonnes" });
    await columns.getByRole("button", { name: "Ajouter une colonne", exact: true }).click();
    await columns.getByRole("combobox", { name: "Type de la colonne 2" }).selectOptions("uuid");
    await dialog.getByRole("button", { name: "Créer" }).click();

    // Column 1 is left out of the table, but it is still the first one of the list.
    await expect
      .element(dialog.getByRole("alert"), SOON)
      .toHaveTextContent("La colonne 2 n'a pas de nom.");
    expect(batches).toEqual([]);
  });
});
