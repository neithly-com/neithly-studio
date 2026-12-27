// The type of a table, in its form (ADR 0100), when it cannot be read: said, never shown as none.
import "../../styles.css";
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { CLIENTS, people, typedProject } from "#src/components/table-types/fixture";
import { project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));
const SOON = { timeout: 5000 };
const editor = `/projects/boutique/editor?path=${encodeURIComponent(CLIENTS)}`;

beforeEach(async () => {
  await page.viewport(1440, 900);
});

describe("the type of a table that cannot be read", () => {
  it("says that the type is unread, tries again, and changes no column before it is known", async () => {
    const { state, handlers } = typedProject([people]);
    state.unread = "types";
    worker.use(...handlers);
    const screen = await renderApp(editor);
    await expect
      .element(screen.getByText("Impossible de lire le type de la table."), SOON)
      .toBeVisible();
    const columns = screen.getByRole("table", { name: "Colonnes de clients", exact: true });
    await columns.getByRole("button", { name: "Retirer la colonne bloque" }).click();
    await expect
      .element(screen.getByText(/si une extension utilise la colonne bloque/), SOON)
      .toBeVisible();
    expect(state.drafts.size).toBe(0);

    state.unread = undefined;
    await screen.getByRole("button", { name: "Réessayer" }).click();
    await expect
      .element(screen.getByRole("combobox", { name: "Type de la table" }), SOON)
      .toHaveValue("Utilisateurs");
  });

  it("says why a file written another way is not read", async () => {
    const { state, handlers } = typedProject([people]);
    const path = "packages/db/src/table-types.ts";
    const text = `${path} is not written the way the tool does`;
    state.unread = "types";
    state.why = {
      statusCode: 409,
      problem: "table_types_unread",
      problems: [text],
      said: [{ text, message: { code: "typesUnread", path } }],
    };
    worker.use(...handlers);
    const screen = await renderApp(editor);
    await expect
      .element(screen.getByText(/table-types\.ts n'est pas écrit comme l'outil le fait/), SOON)
      .toBeVisible();
    expect(screen.getByRole("combobox", { name: "Type de la table" }).query()).toBeNull();
  });

  it("keeps what is chosen when the types, read again, cannot be", async () => {
    const { state, handlers } = typedProject([{ ...people, tables: [] }]);
    worker.use(...handlers);
    const screen = await renderApp(editor);
    const type = screen.getByRole("combobox", { name: "Type de la table" });
    await type.click(SOON);
    await page.getByRole("option", { name: /^Utilisateurs/ }).click(SOON);
    // A draft of the types saved elsewhere: once seen, they are read again.
    state.drafts.set("packages/db/src/table-types.ts", "");
    state.unread = "types";
    const before = state.reads;
    await screen.getByRole("button", { name: "Ajouter une colonne" }).click();
    await expect.poll(() => state.reads, SOON).toBeGreaterThan(before);
    await expect
      .element(screen.getByRole("textbox", { name: /^Nom de la colonne/ }).last())
      .toBeVisible();
    await expect.element(type).toHaveValue("Utilisateurs");
  });
});
