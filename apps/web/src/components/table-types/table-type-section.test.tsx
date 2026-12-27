// What a table is for, in its form and in the lists of tables (ADR 0100): its type, and the column
// that answers each thing the extensions ask of it.
import "../../styles.css";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import {
  getListProjectsMockHandler,
  getReadEnvironmentEngineMockHandler,
  getReadEnvironmentTablesMockHandler,
} from "#src/api/generated/api.msw";
import {
  BASIC,
  CLIENTS,
  EMAIL,
  groups,
  people,
  typedProject,
} from "#src/components/table-types/fixture";
import { engine, project, signedIn } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));
const SOON = { timeout: 5000 };
const editor = `/projects/boutique/editor?path=${encodeURIComponent(CLIENTS)}`;
const free = { ...people, tables: [] };

beforeEach(async () => {
  await page.viewport(1440, 900);
});

/** The project with these types, open on the form of its table `clients`. */
async function open(...types: Parameters<typeof typedProject>[0]) {
  const { state, handlers } = typedProject(types);
  worker.use(...handlers);
  const screen = await renderApp(editor);
  const type = screen.getByRole("combobox", { name: "Type de la table" });
  await expect.element(type, SOON).toBeVisible();
  return {
    state,
    screen,
    type,
    match: screen.getByRole("table", { name: "Colonnes de clients pour le type Utilisateurs" }),
    /** Chooses in a field of the form. */
    choose: async (field: string, option: RegExp) => {
      await screen.getByRole("combobox", { name: field }).click(SOON);
      await page.getByRole("option", { name: option }).click(SOON);
    },
  };
}

describe("the type of a table, in its form", () => {
  it("says what is asked, of which kind, which column answers and who asks, once for two extensions", async () => {
    const { type, match } = await open(people, groups);
    await expect.element(type).toHaveValue("Utilisateurs");
    const lines = [...match.element().querySelectorAll("tbody tr")].map((line) => [
      line.querySelector("th")?.textContent.trim(),
      line.querySelector("td")?.textContent,
      line.querySelector<HTMLInputElement>("input")?.value,
      line.querySelector("td:last-child")?.textContent,
    ]);
    expect(lines).toEqual([
      ["Identifiant obligatoire", "uuidentiertexte", "id", "Type Utilisateurs"],
      ["Nom affiché", "texte", "", "Type Utilisateurs"],
      ["E-mail obligatoire", "texte", "courriel", "basic-authgithub-auth"],
      ["Compte bloqué", "booléen", "bloque", "basic-authgithub-auth"],
    ]);
    // Its two parts, in the order they are read.
    await expect.element(match.getByText("prenom")).toBeVisible();
    await expect.element(match.getByText("nom", { exact: true })).toBeVisible();
  });

  it("saves another column for all the extensions that ask the same", async () => {
    const { state, choose } = await open(people);
    await choose("Compte bloqué", /^Aucune/);
    await expect
      .poll(() => state.sent.at(-1), SOON)
      .toMatchObject({
        branch: "main",
        match: {
          type: "users",
          table: { name: "clients" },
          id: "id",
          name: ["prenom", "nom"],
          columns: {
            "neithly-com--basic-auth": { email: { column: "courriel" }, blocked: null },
            "neithly-com--github-auth": { email: { column: "courriel" }, blocked: null },
          },
        },
      });
  });

  it("greys out the columns of another kind, with theirs, and offers a new one", async () => {
    const { screen } = await open(people);
    await screen.getByRole("combobox", { name: "Compte bloqué" }).click(SOON);
    await expect
      .element(page.getByRole("option", { name: /courriel/ }))
      .toHaveAttribute("aria-disabled", "true");
    await expect.element(page.getByRole("option", { name: /^courriel\s*texte$/ })).toBeVisible();
    await expect.element(page.getByRole("option", { name: /^blocked\s*à créer$/ })).toBeVisible();
  });

  it("keeps a type here until everything needed has its column", async () => {
    const { state, choose, match, screen } = await open(free);
    await choose("Type de la table", /^Utilisateurs/);
    await expect.element(match).toBeVisible();
    // Several columns hold a text: which is the e-mail is for the person to say.
    await expect.element(screen.getByRole("combobox", { name: "E-mail" })).toHaveValue("");
    expect(state.sent).toEqual([]);
    await choose("E-mail", /^courriel/);
    await expect.poll(() => state.sent.length, SOON).toBe(1);
    expect(state.sent[0]?.match).toMatchObject({
      type: "users",
      columns: { "neithly-com--basic-auth": { email: { column: "courriel" }, blocked: null } },
    });
  });

  it("offers no type another table has, and says which one", async () => {
    const { type } = await open(free, groups);
    await type.click();
    await expect.element(page.getByText("De l'extension Portée")).toBeVisible();
    await expect
      .element(page.getByRole("option", { name: /^Groupes\s*déjà equipes$/ }))
      .toHaveAttribute("aria-disabled", "true");
  });

  it("asks before it takes off a type that extensions work on", async () => {
    const { state, choose, screen, type } = await open(people);
    await choose("Type de la table", /^Aucun/);
    const dialog = screen.getByRole("alertdialog", { name: "Retirer le type Utilisateurs ?" });
    await expect
      .element(dialog.getByText(/Basic Auth et GitHub Auth ne trouveront plus les personnes/))
      .toBeVisible();
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect.element(type).toHaveValue("Utilisateurs");
    expect(state.sent).toEqual([]);

    await choose("Type de la table", /^Aucun/);
    await dialog.getByRole("button", { name: "Retirer le type" }).click();
    await expect
      .poll(() => state.sent, SOON)
      .toEqual([{ branch: "main", leaves: { type: "users", table: "clients" } }]);
  });

  it("says why a change was refused, and keeps what was chosen", async () => {
    const { state, choose, screen } = await open(people);
    const text = "People: The type of clients is written elsewhere";
    state.refuse = { statusCode: 409, problem: "table_type_not_changed", problems: [text] };
    await choose("Compte bloqué", /^Aucune/);
    await expect
      .element(screen.getByText(/^Le type de la table n'a pas changé/), SOON)
      .toBeVisible();
    await expect
      .element(screen.getByRole("combobox", { name: "Compte bloqué" }))
      .toHaveValue("Aucune");
  });

  it("takes off what the change before it gave, before the types are read again", async () => {
    const teams = { ...groups, unique: false, asked: [], tables: [] };
    const { state, choose } = await open({ ...people, asked: [], tables: [] }, teams);
    let answer = () => {};
    state.hold = new Promise((resolve) => (answer = resolve));
    await choose("Type de la table", /^Utilisateurs/);
    await expect.poll(() => state.sent.length, SOON).toBe(1);
    await choose("Type de la table", /^Aucun/);
    await choose("Type de la table", /^Groupes/);
    answer();
    await expect
      .poll(() => state.sent.slice(1), SOON)
      .toMatchObject([
        { leaves: { type: "users", table: "clients" }, match: { type: teams.type } },
      ]);
  });

  it("gives a type up while it is being written", async () => {
    const { state, choose } = await open({ ...people, asked: [], tables: [] });
    let answer = () => {};
    state.hold = new Promise((resolve) => (answer = resolve));
    await choose("Type de la table", /^Utilisateurs/);
    await expect.poll(() => state.sent.length, SOON).toBe(1);
    await choose("Type de la table", /^Aucun/);
    answer();
    await expect
      .poll(() => state.sent.at(-1), SOON)
      .toEqual({ branch: "main", leaves: { type: "users", table: "clients" } });
  });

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

  it("is only shown to who may not write, on a table that has one", async () => {
    worker.use(
      http.get("*/session", () =>
        HttpResponse.json({ ...signedIn, account: { ...signedIn.account, role: "reader" } }),
      ),
    );
    const { type } = await open(people);
    await expect.element(type).toBeDisabled();
  });

  it("answers, for a column renamed, only what is still asked", async () => {
    const { state, screen } = await open({
      ...people,
      asked: [{ extension: BASIC, columns: [EMAIL] }],
    });
    const columns = screen.getByRole("table", { name: "Colonnes de clients", exact: true });
    await columns.getByRole("textbox", { name: "Nom de la colonne courriel" }).fill("mail");
    await userEvent.keyboard("{Tab}");
    await expect
      .poll(() => state.sent.at(-1)?.match?.columns, SOON)
      .toEqual({ [BASIC.key]: { email: { column: "mail" } } });
  });

  it("follows a column renamed in the form, and keeps one that is used", async () => {
    const { state, screen } = await open(people);
    const columns = screen.getByRole("table", { name: "Colonnes de clients", exact: true });
    await columns.getByRole("button", { name: "Retirer la colonne bloque" }).click();
    await expect
      .element(
        screen.getByText(/La colonne bloque est utilisée pour : Compte bloqué \(Basic Auth\)/),
      )
      .toBeVisible();
    expect(state.drafts.size).toBe(0);

    await columns.getByRole("textbox", { name: "Nom de la colonne courriel" }).fill("mail");
    await userEvent.keyboard("{Tab}");
    await expect
      .poll(() => state.sent.at(-1)?.match?.columns, SOON)
      .toMatchObject({
        "neithly-com--basic-auth": { email: { column: "mail" }, blocked: { column: "bloque" } },
      });
    // The server read the draft with the new name: it was saved first.
    expect(state.drafts.get(CLIENTS)).toContain("mail: text()");
  });
});

describe("the tag of a type", () => {
  it("is in the list of the elements, and says who brings it on hover only", async () => {
    const { screen } = await open(people, groups);
    const tables = screen.getByRole("region", { name: "Tables" });
    await expect.element(tables.getByText("Utilisateurs")).toBeVisible();
    expect(tables.getByText(/Portée/).query()).toBeNull();
    await tables.getByText("Groupes").hover();
    await expect.element(page.getByText("Type apporté par l'extension Portée"), SOON).toBeVisible();
  });

  it("is on the card of the table in the database, before its columns", async () => {
    const { handlers } = typedProject([people, groups]);
    const id = { name: "id", type: "uuid", notNull: true, hasDefault: false, primaryKey: true };
    worker.use(
      ...handlers,
      http.get("*/projects/:projectId/applications", () =>
        HttpResponse.json({
          branch: "main",
          problem: null,
          changed: false,
          applications: project.applications,
          kinds: {},
          unrecognised: [],
        }),
      ),
      getReadEnvironmentEngineMockHandler(engine),
      getReadEnvironmentTablesMockHandler({
        writes: true,
        tables: ["clients", "equipes", "produits"].map((name) => ({
          name,
          columns: [id],
          primaryKey: ["id"],
          foreignKeys: [],
        })),
      }),
    );
    const screen = await renderApp("/projects/boutique/environments/production/database");
    const cards = screen.getByRole("list", { name: "Tables" });
    await expect.element(cards.getByText("Utilisateurs"), SOON).toBeVisible();
    const heads = [...cards.element().querySelectorAll("button > span:first-of-type")];
    expect(heads.map((head) => head.textContent)).toEqual([
      "clientsUtilisateurs1 colonne",
      "equipesGroupes1 colonne",
      "produits1 colonne",
    ]);
  });
});
