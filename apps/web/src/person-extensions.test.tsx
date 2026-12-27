import "./styles.css";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { page as browser } from "vitest/browser";

import {
  getActOnPersonMockHandler,
  getListEnvironmentRowsMockHandler,
  getListProjectsMockHandler,
  getReadEnvironmentEngineMockHandler,
  getReadEnvironmentHealthMockHandler,
  getReadEnvironmentTablesMockHandler,
  getReadPersonExtensionsMockHandler,
} from "#src/api/generated/api.msw";
import {
  accessLink,
  basicAuth,
  clients,
  DONE,
  LEA,
  LINK,
  row,
} from "#src/person-extensions.fixture";
import { engine, healthFrom, MAIN_API, project, signedIn, tables } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

/** What the console sent. */
let sent: unknown[] = [];

const isProtected = (protectedOne: boolean) =>
  getListProjectsMockHandler({
    projects: [
      {
        ...project,
        environments: project.environments.map((each) => ({ ...each, protected: protectedOne })),
      },
    ],
  });
const ofRevision = (revision: number) =>
  getReadEnvironmentHealthMockHandler(
    healthFrom({ state: "up", revision, runs: {}, counts: "active", recent: null, workflows: 0 }),
  );
const LOST = { statusCode: 424, problem: "unreachable", message: "down" };
const BLOCKED = { statusCode: 409, message: "Ce compte est bloqué." };
const refused = (method: "get" | "post", path: string, body: typeof LOST | typeof BLOCKED) =>
  http[method](`*/people/${path}`, () => HttpResponse.json(body, { status: body.statusCode }));
const signedInAs = (role: "developer" | "reader") =>
  http.get("*/session", () =>
    HttpResponse.json({ ...signedIn, account: { ...signedIn.account, role } }),
  );

const worker = mockApi(
  isProtected(true),
  getReadEnvironmentEngineMockHandler(engine),
  ofRevision(31),
  getReadEnvironmentTablesMockHandler({ ...tables, tables: [clients, ...tables.tables] }),
  getListEnvironmentRowsMockHandler({ rows: [row], total: 1 }),
  getReadPersonExtensionsMockHandler(LEA),
  getActOnPersonMockHandler(async ({ request }) => {
    sent.push(await request.json());
    return DONE;
  }),
);

beforeEach(() => {
  sent = [];
});

async function openLea() {
  await browser.viewport(1270, 800);
  const screen = await renderApp(
    "/projects/boutique/environments/production/database?table=clients",
  );
  await screen.getByRole("button", { name: "Ouvrir la ligne lea" }).click();
  const panel = screen.getByRole("region", { name: "Ligne lea" });
  await expect.element(panel).toBeVisible();
  return { screen, panel };
}

async function openExtensions() {
  const opened = await openLea();
  await opened.panel.getByRole("button", { name: "Extensions" }).click();
  return opened;
}

const actButton = { name: "Créer un lien d'accès" };

describe("what the extensions know of a person, on their row", () => {
  it("is one card an extension, the first one open, in the language of the console", async () => {
    const { panel } = await openExtensions();

    await expect.element(panel.getByText("Mot de passe choisi")).toBeVisible();
    await expect.element(panel.getByText(/Mot de passe oublié/)).toBeVisible();
    await expect.element(panel.getByText("Groupe : Nord")).toBeVisible();
    await expect.element(panel.getByText("scope", { exact: true })).toBeVisible();
    // Nothing to save there: that side writes no column.
    await expect
      .element(panel.getByRole("button", { name: "Enregistrer" }))
      .not.toBeInTheDocument();
  });

  it("says which application did not answer, and which extension could not say", async () => {
    worker.use(
      getReadPersonExtensionsMockHandler({
        ...LEA,
        extensions: [{ ...basicAuth, status: null, detail: null, failed: true, actions: [] }],
        unanswered: ["Livraisons"],
      }),
    );
    const { panel } = await openExtensions();

    await expect.element(panel.getByText(/Pas de réponse de Livraisons/)).toBeVisible();
    await expect.element(panel.getByText("Pas de réponse", { exact: true })).toBeVisible();
    await expect.element(panel.getByText(/Le journal de l'application/)).toBeVisible();
  });

  it.each([
    [
      "there is none",
      getReadPersonExtensionsMockHandler({ ...LEA, extensions: [] }),
      /^Aucune ext/,
    ],
    [
      "the person is gone",
      refused("get", "extensions", { statusCode: 404, message: "No such person" }),
      /n'est plus dans l'application/,
    ],
    ["it could not be read", refused("get", "extensions", LOST), "Réessayer"],
  ])("says that %s", async (_, answered, said) => {
    worker.use(answered);
    const { panel } = await openExtensions();

    await expect.element(panel.getByText(said)).toBeVisible();
  });

  it.each([
    ["of a project that predates it", () => [ofRevision(30)]],
    [
      "of a table with no people",
      () => [
        getReadEnvironmentTablesMockHandler({
          ...tables,
          tables: [{ ...clients, people: undefined }, ...tables.tables],
        }),
      ],
    ],
  ])("is not offered on the row %s", async (_, handlers) => {
    worker.use(...handlers());
    const { panel } = await openLea();

    await expect.element(panel.getByRole("button", { name: "JSON" })).toBeVisible();
    await expect.element(panel.getByRole("button", { name: "Extensions" })).not.toBeInTheDocument();
  });
});

describe("an action of an extension on a person", () => {
  it("asks an admin for the name of a protected environment, then gives what to copy", async () => {
    const { screen, panel } = await openExtensions();
    await panel.getByRole("button", actButton).click();
    const dialog = screen.getByRole("alertdialog", {
      name: "Créer un lien d'accès pour Léa Morel ?",
    });
    const confirm = dialog.getByRole("button", actButton);

    await expect
      .element(dialog.getByText("Ce que permet cette action de basic-auth"))
      .toBeVisible();
    await expect.element(dialog.getByText(/Qui l'ouvre entre dans son compte/)).toBeVisible();
    await expect.element(dialog.getByText(/noté à votre nom/)).toBeVisible();
    await expect.element(dialog.getByText(/Son mot de passe actuel/)).toBeVisible();
    await expect.element(confirm).toBeDisabled();
    await dialog.getByRole("textbox").fill("production");
    await expect.element(confirm).toBeDisabled();
    await dialog.getByRole("textbox").fill("Production");
    await confirm.click();

    await expect.element(dialog).not.toBeInTheDocument();
    expect(sent).toEqual([
      {
        id: "lea",
        applicationId: MAIN_API,
        extension: "neithly-com--basic-auth",
        action: "create-an-access-link",
      },
    ]);
    await expect.element(panel.getByText("Lien créé, valable 24 h")).toBeVisible();
    await expect.element(panel.getByRole("textbox")).toHaveValue(LINK);
    await expect.element(panel.getByRole("button", { name: "Copier" })).toBeVisible();
    await expect
      .element(panel.getByRole("link", { name: "l'activité de l'outil" }))
      .toHaveAttribute("href", "/people?tab=activity");
    // The button that asked is gone: the link takes the focus.
    await expect.element(panel.getByRole("textbox")).toHaveFocus();
  });

  it("asks no name elsewhere, and warns by itself when its author wrote nothing", async () => {
    worker.use(
      isProtected(false),
      signedInAs("developer"),
      getReadPersonExtensionsMockHandler({
        ...LEA,
        extensions: [{ ...basicAuth, actions: [{ ...accessLink, allows: [], keeps: [] }] }],
      }),
    );
    const { screen, panel } = await openExtensions();
    await panel.getByRole("button", actButton).click();
    const dialog = screen.getByRole("alertdialog");

    await expect.element(dialog.getByText("Une action de basic-auth")).toBeVisible();
    await expect.element(dialog.getByText(/n'a pas dit ce qu'elle permet/)).toBeVisible();
    await expect.element(dialog.getByText("Ce qui reste")).not.toBeInTheDocument();
    await expect.element(dialog.getByRole("textbox")).not.toBeInTheDocument();
    await dialog.getByRole("button", actButton).click();

    // The activity is for the admins: a developer reads that it is noted, with no link.
    await expect.element(panel.getByText("Noté dans l'activité de l'outil")).toBeVisible();
    await expect.element(panel.getByRole("link")).not.toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });

  it("is greyed for a developer in a protected environment, who reads whom to ask", async () => {
    worker.use(
      signedInAs("developer"),
      getReadPersonExtensionsMockHandler({ ...LEA, admins: ["Ada Lovelace"] }),
    );
    const { panel } = await openExtensions();

    await expect.element(panel.getByRole("button", actButton)).toBeDisabled();
    await expect
      .element(panel.getByText(/seul un administrateur de l'outil.*Demandez à Ada Lovelace\./))
      .toBeVisible();
  });

  it("is not shown to a reader, who sees what the extensions say", async () => {
    worker.use(signedInAs("reader"));
    const { panel } = await openExtensions();

    await expect.element(panel.getByText("Mot de passe choisi")).toBeVisible();
    await expect.element(panel.getByRole("button", actButton)).not.toBeInTheDocument();
    await expect.element(panel.getByText(/administrateur/)).not.toBeInTheDocument();
  });

  it.each([
    ["the sentence of the author when it refuses", BLOCKED, "Ce compte est bloqué."],
    [
      "that it may have run when the answer is lost",
      LOST,
      "Injoignable : pas de réponse. L'action a peut-être été faite : regardez l'état avant de recommencer.",
    ],
    [
      "that it may have run when the application failed",
      { ...LOST, problem: "failed" },
      /L'action a peut-être été faite/,
    ],
    [
      "that it is gone when the application no longer has it",
      { statusCode: 404, message: "No such action" },
      /ou cette action n'est plus dans l'application/,
    ],
  ])("stays asked, says %s, and reads the extensions again", async (_, body, said) => {
    let reads = 0;
    worker.use(
      refused("post", "actions", body),
      getReadPersonExtensionsMockHandler(async () => {
        reads += 1;
        return LEA;
      }),
    );
    const { screen, panel } = await openExtensions();
    await panel.getByRole("button", actButton).click();
    const dialog = screen.getByRole("alertdialog");
    await dialog.getByRole("textbox").fill("Production");
    await dialog.getByRole("button", actButton).click();

    await expect.element(dialog.getByRole("alert")).toMatchTextContent(said);
    await expect.poll(() => reads).toBe(2);
  });
});
