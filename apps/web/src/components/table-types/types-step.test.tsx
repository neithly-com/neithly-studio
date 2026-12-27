// The step of the window that adds an extension where it is given the tables of the project it works
// on (ADR 0100): one that is there, a new one, or the one that has the type already.
import "../../styles.css";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import {
  getListExtensionsMockHandler,
  getListProjectsMockHandler,
} from "#src/api/generated/api.msw";
import type {
  AddProjectExtensionBody,
  ExtensionItem,
  TableTypesTypesItem,
} from "#src/api/generated/api.schemas";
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
import { MAIN_API, project } from "#src/test-fixtures";
import { emptyPreview } from "#src/test-preview";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));
const SOON = { timeout: 5000 };
const FIDELITY = { key: "neithly-com--fidelity", name: "Fidélité" };

const extensionOf = ({ key, name }: typeof BASIC): ExtensionItem => ({
  id: key,
  name,
  version: "2.0.0",
  description: null,
  type: "module",
  tier: "official",
  source: {
    repository: "neithly-com/neithly-studio-extensions",
    folder: key,
    ref: "v2.0.0",
    commit: "a".repeat(40),
    installedAt: "2026-12-20T01:00:00.000Z",
  },
  family: null,
  language: null,
  model: false,
  targets: ["nestjs"],
  planSettings: [],
  tools: [],
  uses: [],
  icon: null,
  banner: null,
});
const preview = {
  ...emptyPreview,
  plan: "",
  files: [{ path: "packages/db/src/table-types.ts", change: "added" }],
};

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
  worker.use(
    ...handlers,
    http.get("*/projects/:projectId/applications", () =>
      HttpResponse.json({
        branch: "main",
        devBranch: null,
        problem: null,
        changed: false,
        applications: [project.applications[0]],
        kinds: { [MAIN_API]: "nestjs" },
        unrecognised: [],
      }),
    ),
    http.get("*/projects/:projectId/extensions", () =>
      HttpResponse.json({ branch: "main", extensions: [] }),
    ),
    http.post("*/projects/:projectId/extensions/:id/preview", async ({ request }) => {
      const body = (await request.json()) as AddProjectExtensionBody;
      previewed.push(body);
      const problems = body.tableTypes ? [] : ["Choose the table of the type"];
      return HttpResponse.json({ ...preview, tableTypes: asked, problems });
    }),
    http.post("*/projects/:projectId/extensions/:id", async ({ request }) => {
      sent.push((await request.json()) as AddProjectExtensionBody);
      return HttpResponse.json(
        { branch: "main", files: [], extensions: [added.key] },
        { status: 201 },
      );
    }),
    http.get("*/marketplace", () =>
      HttpResponse.json({ extensions: [], fetchedAt: "2026-12-26T00:00:00.000Z", stale: false }),
    ),
    http.get("*/projects/:projectId/extension-screens", () => HttpResponse.json({ screens: [] })),
    getListExtensionsMockHandler({ extensions: [extensionOf(added)], unread: 0 }),
  );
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
