import "./styles.css";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { page as browser, userEvent } from "vitest/browser";

import {
  getChangePersonAccessMockHandler,
  getListEnvironmentRowsMockHandler,
  getListProjectsMockHandler,
  getReadEnvironmentEngineMockHandler,
  getReadEnvironmentHealthMockHandler,
  getReadEnvironmentTablesMockHandler,
} from "#src/api/generated/api.msw";
import { engine, healthFrom, project, signedIn, tables } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const column = (name: string, type: string, more = {}) => ({
  name,
  type,
  notNull: true,
  hasDefault: false,
  primaryKey: false,
  ...more,
});
/** The people who sign in, as the code of the tool declares them (ADR 0069). */
const people = {
  name: "auth_users",
  columns: [
    column("id", "text", { primaryKey: true }),
    column("provider", "text"),
    column("name", "text", { notNull: false }),
    column("role", "text", { notNull: false, values: ["membre", "responsable"] }),
    column("blocked", "boolean", { hasDefault: true }),
    column("created_at", "timestamp with time zone", { hasDefault: true }),
  ],
  primaryKey: ["id"],
  foreignKeys: [],
};
const LEA = {
  id: "u-1",
  provider: "neithly-com/basic-auth",
  name: "lea@boutique.example",
  role: "membre" as string | null,
  blocked: false,
  created_at: "2026-12-15T09:42:17.000Z",
};

/** The rows as the project holds them, and what the console sent. */
let lea = LEA;
let sent: unknown[] = [];

const isProtected = (protectedOne: boolean) =>
  getListProjectsMockHandler({
    projects: [
      {
        ...project,
        environments: project.environments.map((environment) => ({
          ...environment,
          protected: environment.slug === "production" && protectedOne,
        })),
      },
    ],
  });
const ofRevision = (revision: number) =>
  getReadEnvironmentHealthMockHandler(
    healthFrom({ state: "up", revision, runs: {}, counts: "active", recent: null, workflows: 0 }),
  );

const worker = mockApi(
  isProtected(true),
  getReadEnvironmentEngineMockHandler(engine),
  ofRevision(26),
  getReadEnvironmentTablesMockHandler({ ...tables, tables: [people, ...tables.tables] }),
  getListEnvironmentRowsMockHandler(() => ({ rows: [lea], total: 1 })),
  getChangePersonAccessMockHandler(async ({ request }) => {
    const { id, ...change } = await request.json();
    sent.push({ id, ...change });
    lea = { ...lea, ...change };
    return { id, role: lea.role, blocked: lea.blocked };
  }),
);

beforeEach(() => {
  lea = LEA;
  sent = [];
});

async function openLea() {
  await browser.viewport(1280, 800);
  const screen = await renderApp(
    "/projects/boutique/environments/production/database?table=auth_users",
  );
  await screen.getByRole("button", { name: "Ouvrir la ligne u-1" }).click();
  await expect.element(screen.getByRole("region", { name: "Ligne u-1" })).toBeVisible();
  return screen;
}

describe("the access of a person where the rows are read only", () => {
  it("changes their role and blocks them, once the name of the environment is typed", async () => {
    const screen = await openLea();
    await screen.getByRole("button", { name: "Modifier l'accès" }).click();
    const dialog = screen.getByRole("dialog", { name: "Modifier l'accès en Production ?" });
    const save = dialog.getByRole("button", { name: "Enregistrer" });
    await expect.element(dialog.getByText("lea@boutique.example")).toBeVisible();
    await expect
      .element(dialog.getByRole("button", { name: "membre" }))
      .toHaveAttribute("aria-pressed", "true");

    // Nothing changed: the name alone saves nothing.
    const name = dialog.getByRole("textbox", { name: /tapez le nom de l'environnement/ });
    await name.fill("Production");
    await expect.element(save).toBeDisabled();
    await dialog.getByRole("button", { name: "responsable" }).click();
    await dialog.getByRole("switch", { name: "Bloquer cette personne" }).click();
    await expect.element(dialog.getByText("Rôle : membre devient responsable")).toBeVisible();
    await expect.element(dialog.getByText("Accès bloqué")).toBeVisible();
    await name.fill("production");
    await expect.element(save).toBeDisabled();
    expect(sent).toEqual([]);
    await name.fill("Production");
    await save.click();

    await expect.element(dialog).not.toBeInTheDocument();
    expect(sent).toEqual([{ id: "u-1", role: "responsable", blocked: true }]);
    // The row says it, in its panel and in the table read again.
    const panel = screen.getByRole("region", { name: "Ligne u-1" });
    await expect.element(panel.getByRole("textbox", { name: "role" })).toHaveValue("responsable");
    await expect
      .element(screen.getByRole("table").getByText("responsable", { exact: true }))
      .toBeVisible();
  });

  it("is offered where nothing is protected but the rows are closed to writing", async () => {
    worker.use(
      isProtected(false),
      getReadEnvironmentTablesMockHandler({
        ...tables,
        writes: false,
        tables: [people, ...tables.tables],
      }),
    );
    const screen = await openLea();
    await screen.getByRole("button", { name: "Modifier l'accès" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByRole("button", { name: "responsable" }).click();
    await dialog.getByRole("textbox").fill("Production");
    await dialog.getByRole("button", { name: "Enregistrer" }).click();

    await expect.element(dialog).not.toBeInTheDocument();
    expect(sent).toEqual([{ id: "u-1", role: "responsable" }]);
  });

  it("takes a role away with its own chip, and sends nothing of what stays", async () => {
    const screen = await openLea();
    await screen.getByRole("button", { name: "Modifier l'accès" }).click();
    const dialog = screen.getByRole("dialog");

    await dialog.getByRole("button", { name: "membre" }).click();
    await expect.element(dialog.getByText("Rôle : membre devient aucun")).toBeVisible();
    await dialog.getByRole("textbox").fill("Production");
    await userEvent.keyboard("{Enter}");

    await expect.element(dialog).not.toBeInTheDocument();
    expect(sent).toEqual([{ id: "u-1", role: null }]);
  });

  it("forgets what was chosen when it is cancelled", async () => {
    const screen = await openLea();
    const open = screen.getByRole("button", { name: "Modifier l'accès" });
    await open.click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByRole("button", { name: "responsable" }).click();
    await dialog.getByRole("textbox").fill("Production");
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect.element(dialog).not.toBeInTheDocument();

    await open.click();

    await expect
      .element(dialog.getByRole("button", { name: "membre" }))
      .toHaveAttribute("aria-pressed", "true");
    await expect.element(dialog.getByRole("textbox")).toHaveValue("");
    expect(sent).toEqual([]);
  });

  it.each([
    [
      "the application does not answer",
      { status: 424, body: { statusCode: 424, problem: "unreachable", message: "down" } },
      "Injoignable : pas de réponse. L'écriture a pu se faire : relisez la table avant de recommencer.",
    ],
    [
      "they are no longer an admin",
      { status: 403, body: { statusCode: 403, problem: "admin_only", message: "Only an admin" } },
      "Seul un administrateur peut faire cela.",
    ],
  ])("stays open and says why when %s", async (_, { status, body }, said) => {
    worker.use(http.patch("*/people", () => HttpResponse.json(body, { status })));
    const screen = await openLea();
    await screen.getByRole("button", { name: "Modifier l'accès" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByRole("switch").click();
    await dialog.getByRole("textbox").fill("Production");
    await dialog.getByRole("button", { name: "Enregistrer" }).click();

    await expect.element(dialog.getByRole("alert")).toHaveTextContent(said);
    await expect.element(dialog.getByRole("switch")).toBeChecked();
  });

  it.each([
    [
      "to someone who is not an admin of the tool",
      () =>
        http.get("*/session", () =>
          HttpResponse.json({ ...signedIn, account: { ...signedIn.account, role: "developer" } }),
        ),
    ],
    ["by an application of before revision 26", () => ofRevision(25)],
    ["where the row itself is written", () => isProtected(false)],
  ])("is not offered %s", async (_, handler) => {
    worker.use(handler());
    const screen = await openLea();

    // What the panel shows once all is read.
    await expect.element(screen.getByRole("group", { name: "Vue de la ligne" })).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Modifier l'accès" }))
      .not.toBeInTheDocument();
  });

  describe("in a table of the project, which holds the people (revision 30)", () => {
    const clients = {
      name: "clients",
      columns: [
        column("id", "integer", { primaryKey: true }),
        column("prenom", "text"),
        column("nom", "text"),
        // Its own word for something else: not the role the tool writes.
        column("role", "text", { values: ["acheteur", "vendeur"] }),
        column("bloque", "boolean"),
      ],
      primaryKey: ["id"],
      foreignKeys: [],
      people: { id: "id", displayName: ["prenom", "nom"], blocked: ["bloque"] },
    };
    let row = { id: 7, prenom: "Léa", nom: "Morel", role: "acheteur", bloque: false };
    const open = async (table: { name: string; people?: object }) => {
      row = { ...row, bloque: false };
      worker.use(
        ofRevision(30),
        getReadEnvironmentTablesMockHandler({ ...tables, tables: [table as typeof clients] }),
        getListEnvironmentRowsMockHandler(() => ({ rows: [row], total: 1 })),
        getChangePersonAccessMockHandler(async ({ request }) => {
          const change = await request.json();
          sent.push(change);
          row = { ...row, bloque: change.blocked === true };
          return { id: change.id, role: null, blocked: row.bloque };
        }),
      );
      await browser.viewport(1280, 800);
      const screen = await renderApp(
        `/projects/boutique/environments/production/database?table=${table.name}`,
      );
      await screen.getByRole("button", { name: "Ouvrir la ligne 7" }).click();
      await expect.element(screen.getByRole("group", { name: "Vue de la ligne" })).toBeVisible();
      return screen;
    };

    it("blocks a person by their name and the column of the project, with no role to give", async () => {
      const screen = await open(clients);
      await screen.getByRole("button", { name: "Modifier l'accès" }).click();
      const dialog = screen.getByRole("dialog");
      await expect.element(dialog.getByText("Léa Morel")).toBeVisible();
      await expect
        .element(dialog.getByRole("button", { name: "acheteur" }))
        .not.toBeInTheDocument();
      await dialog.getByRole("switch", { name: "Bloquer cette personne" }).click();
      await dialog.getByRole("textbox").fill("Production");
      await dialog.getByRole("button", { name: "Enregistrer" }).click();

      await expect.element(dialog).not.toBeInTheDocument();
      expect(sent).toEqual([{ id: "7", blocked: true }]);
      await screen.getByRole("button", { name: "Modifier l'accès" }).click();
      await expect.element(screen.getByRole("dialog").getByRole("switch")).toBeChecked();
    });

    it.each([
      ["on auth_users, left beside it", { ...clients, name: "auth_users", people: undefined }],
      ["where no column blocks", { ...clients, people: { ...clients.people, blocked: [] } }],
    ])("offers nothing %s", async (_, table) => {
      const screen = await open(table);
      await expect
        .element(screen.getByRole("button", { name: "Modifier l'accès" }))
        .not.toBeInTheDocument();
    });
  });
});
