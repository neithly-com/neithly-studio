// The step of the window that adds an extension where it is given the tables of the project it works
// on (ADR 0100): one that is there, a new one, or the one that has the type already.
import "../../styles.css";
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { AddProjectExtensionBody, TableTypesTypesItem } from "#src/api/generated/api.schemas";
import { addHandlers } from "#src/components/table-types/add-fixture";
import {
  BASIC,
  BLOCKED,
  EMAIL,
  GITHUB,
  need,
  people,
  SCOPE,
  typedProject,
} from "#src/components/table-types/fixture";
import { project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));
const SOON = { timeout: 5000 };
const FIDELITY = { key: "neithly-com--fidelity", name: "Fidélité" };

beforeEach(async () => {
  await page.viewport(1440, 900);
});

/** The window that adds an extension, on the step of its tables. */
async function open(
  added: typeof BASIC,
  asked: TableTypesTypesItem[],
  {
    there = [],
    unread,
  }: {
    there?: TableTypesTypesItem[];
    unread?: ReturnType<typeof typedProject>["state"]["unread"];
  } = {},
) {
  const previewed: AddProjectExtensionBody[] = [];
  const sent: AddProjectExtensionBody[] = [];
  const { state, handlers } = typedProject(there);
  if (unread) state.unread = unread;
  worker.use(...handlers, ...addHandlers(added, asked, { previewed, sent }));
  const screen = await renderApp(`/extensions/${added.key}?project=boutique`);
  await screen.getByRole("button", { name: "Ajouter aux applications de Boutique" }).click();
  const dialog = screen.getByRole("dialog", { name: `Ajouter ${added.name} à Boutique` });
  const next = dialog.getByRole("button", { name: "Continuer" });
  await expect.element(next, SOON).toBeEnabled();
  await next.click();
  return {
    state,
    previewed,
    sent,
    dialog,
    next,
    steps: () =>
      [...dialog.element().querySelectorAll("ol li:not([aria-hidden])")].map((step) =>
        step.textContent.replace(/^\d/, ""),
      ),
    choose: async (field: string, option: RegExp) => {
      await dialog.getByRole("combobox", { name: field }).click(SOON);
      await page.getByRole("option", { name: option }).click(SOON);
    },
  };
}

const usersFor = (extension: typeof BASIC, ...columns: ReturnType<typeof need>[]) => ({
  ...people,
  asked: [{ extension, columns }],
  tables: [],
});

describe("the tables of the project an extension works on, as it is added", () => {
  it("asks the table of the people, then its columns, and adds with them", async () => {
    const { dialog, next, choose, steps, previewed, sent } = await open(BASIC, [
      usersFor(BASIC, EMAIL, BLOCKED),
    ]);
    expect(steps()).toEqual(["Où l'ajouter", "Table des utilisateurs", "Ce qu'elle apporte"]);
    await expect
      .element(dialog.getByRole("combobox", { name: "Table des utilisateurs" }))
      .toHaveAttribute("placeholder", "Choisir ou créer la table des utilisateurs");
    await expect.element(next).toBeDisabled();

    await choose("Table des utilisateurs", /^clients/);
    await expect
      .element(dialog.getByRole("columnheader", { name: "Colonne de clients" }))
      .toBeVisible();
    // Several texts could be the e-mail; the only yes or no is not guessed for an optional one.
    await expect.element(next).toBeDisabled();
    await choose("E-mail", /^courriel/);
    await choose("Compte bloqué", /^bloque/);
    await expect.element(next).toBeEnabled();
    const match = {
      type: "users",
      table: { name: "clients" },
      id: "id",
      name: [],
      columns: { [BASIC.key]: { email: { column: "courriel" }, blocked: { column: "bloque" } } },
    };
    await expect.poll(() => previewed.at(-1)?.tableTypes, SOON).toEqual([match]);
    await next.click();
    await dialog.getByRole("button", { name: "Ajouter en brouillons" }).click(SOON);
    await expect.poll(() => sent.at(-1)?.tableTypes, SOON).toEqual([match]);
  });

  it("creates a table, a column for each thing asked", async () => {
    const { dialog, next, choose, previewed } = await open(BASIC, [
      usersFor(BASIC, EMAIL, BLOCKED),
    ]);
    await choose("Table des utilisateurs", /^Créer une table/);
    const name = dialog.getByRole("textbox", { name: "Nom de la table" });
    await expect.element(name).toHaveValue("utilisateurs");
    await name.fill("clients");
    await expect.element(dialog.getByText("Le projet a déjà une table clients.")).toBeVisible();
    await expect.element(next).toBeDisabled();
    await name.fill("membres");
    await dialog.getByRole("textbox", { name: "E-mail" }).fill("Mon courriel");
    await expect.element(next).toBeDisabled();
    await dialog.getByRole("textbox", { name: "E-mail" }).fill("courriel");
    await expect.element(next).toBeEnabled();
    await expect
      .poll(() => previewed.at(-1)?.tableTypes, SOON)
      .toEqual([
        {
          type: "users",
          table: { create: "membres" },
          name: ["nom"],
          columns: {
            [BASIC.key]: { email: { create: "courriel" }, blocked: { create: "blocked" } },
          },
        },
      ]);
  });

  it("asks a table known already only what is new, its columns shared", async () => {
    const [clients] = people.tables;
    const there = [
      {
        ...usersFor(BASIC, EMAIL, BLOCKED),
        tables: [{ ...clients!, columns: { [BASIC.key]: clients!.columns[BASIC.key]! } }],
      },
    ];
    const { dialog, next, previewed } = await open(GITHUB, [usersFor(GITHUB, EMAIL, BLOCKED)], {
      there,
    });
    await expect.element(dialog.getByRole("combobox", { name: "E-mail" })).toHaveValue("courriel");
    await expect
      .element(dialog.getByRole("combobox", { name: "Compte bloqué" }))
      .toHaveValue("bloque");
    expect(dialog.getByRole("combobox", { name: "Identifiant" }).query()).toBeNull();
    // The table that has the type is the one taken: nothing says how to get another.
    expect(dialog.getByText(/Pas de table/).query()).toBeNull();
    await expect.element(dialog.getByText("basic-auth").first()).toBeVisible();
    await expect.element(next).toBeEnabled();
    // Neither the identifier nor the name is said again: they stay as they are.
    await expect
      .poll(() => previewed.at(-1)?.tableTypes, SOON)
      .toEqual([
        {
          type: "users",
          table: { name: "clients" },
          columns: {
            [GITHUB.key]: { email: { column: "courriel" }, blocked: { column: "bloque" } },
          },
        },
      ]);
  });

  it("offers a new column when that of another extension is of another kind, and says why", async () => {
    const { dialog, next } = await open(
      FIDELITY,
      [usersFor(FIDELITY, need("blocked", "Bloqué depuis", "timestamp"))],
      { there: [people] },
    );
    await expect
      .element(dialog.getByRole("combobox", { name: "Bloqué depuis" }))
      // `blocked` is no column of the table; `created_at` holds a moment, and is not offered for it.
      .toHaveValue("blocked");
    await expect
      .element(
        dialog.getByText(
          "Nouvelle colonne, créée dans clients. bloque ne convient pas : genre booléen, alors que Fidélité attend date et heure.",
        ),
      )
      .toBeVisible();
    await expect.element(next).toBeEnabled();
  });

  it.each(["types", "index"] as const)(
    "says that the %s are unread, and reads again",
    async (unread) => {
      const { state, dialog, next } = await open(BASIC, [usersFor(BASIC, EMAIL)], { unread });
      await expect
        .element(dialog.getByText(/^Impossible de lire les tables du projet/), SOON)
        .toBeVisible();
      await expect.element(next).toBeDisabled();
      state.unread = undefined;
      await dialog.getByRole("button", { name: "Réessayer" }).click();
      await expect
        .element(dialog.getByRole("combobox", { name: "Table des utilisateurs" }), SOON)
        .toBeVisible();
    },
  );

  it("says whose type it is when two extensions bring one of the same name", async () => {
    const typeOf = (extension: typeof BASIC) => ({
      type: `${extension.key}:groups`,
      label: "Groupes",
      extension,
      unique: true,
      asked: [{ extension, columns: [need("name", "Nom", "text")] }],
      tables: [],
    });
    const { dialog } = await open(SCOPE, [typeOf(SCOPE), typeOf(GITHUB)]);
    for (const { name } of [SCOPE, GITHUB]) {
      await expect
        .element(dialog.getByRole("combobox", { name: `Table Groupes de l'extension ${name}` }))
        .toBeVisible();
    }
  });

  it("says the type and its columns in the language of the console, as the extension translates them (#2410)", async () => {
    const translated = {
      type: `${SCOPE.key}:groups`,
      label: "Groups",
      labels: { fr: "Équipes" },
      extension: SCOPE,
      unique: true,
      asked: [
        {
          extension: SCOPE,
          columns: [
            need("name", "Name", "text", { labels: { fr: "Libellé" } }),
            // No French for this one: what its author wrote shows, not English's own.
            need("parent", "Parent group", "text", { optional: true }),
          ],
        },
      ],
      tables: [],
    };
    const { dialog, choose } = await open(SCOPE, [usersFor(SCOPE), translated]);
    await expect.element(dialog.getByRole("heading", { name: "Table Équipes" })).toBeVisible();
    await expect.element(dialog.getByRole("combobox", { name: "Table Équipes" })).toBeVisible();
    // A type no table has says how to get one, with the words of the type and of its columns.
    const hint = dialog.getByText(/^Pas de table du type/);
    await expect.element(hint).toBeVisible();
    expect(hint.element().textContent.replaceAll("\u00a0", " ")).toBe(
      "Pas de table du type « équipes » ? Choisissez « Créer une table » : Portée la crée avec « Libellé » et « Parent group ».",
    );
    await choose("Table des utilisateurs", /^clients/);
    await choose("Table Équipes", /^equipes/);
    await expect.element(dialog.getByRole("combobox", { name: "Libellé" })).toBeVisible();
    await expect.element(dialog.getByRole("combobox", { name: "Parent group" })).toBeVisible();
    expect(dialog.getByText("Groups", { exact: true }).query()).toBeNull();
  });

  it("goes on without a table for a type made for several, and points links at the people", async () => {
    const columns = [
      need("name", "Nom", "text"),
      need("lead", "Responsable", "link", { to: "users" }),
    ];
    const teams = {
      type: `${SCOPE.key}:groups`,
      label: "Groupes",
      extension: SCOPE,
      unique: false,
      asked: [{ extension: SCOPE, columns }],
      tables: [],
    };
    const { dialog, next, choose, previewed } = await open(SCOPE, [usersFor(SCOPE), teams]);
    await expect.element(dialog.getByRole("heading", { name: "Table Groupes" })).toBeVisible();
    await choose("Table des utilisateurs", /^clients/);
    await expect.element(next).toBeEnabled();
    await choose("Table Groupes", /^equipes/);
    // No column of `equipes` holds the identifier of a person but its own key: offered, not chosen.
    await expect.element(dialog.getByText("→ Utilisateurs")).toBeVisible();
    await choose("Nom", /^nom/);
    await choose("Responsable", /^lead_id\s*à créer$/);
    await expect
      .poll(() => previewed.at(-1)?.tableTypes?.map(({ type }) => type), SOON)
      .toEqual(["users", teams.type]);
  });
});
