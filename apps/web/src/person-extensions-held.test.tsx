import "./styles.css";
import { http, HttpResponse } from "msw";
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
import { engine, healthFrom, project, tables } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const signOut = { ...accessLink, key: "sign-out", name: { en: "Sign out", fr: "Déconnecter" } };
const twoActions = { ...basicAuth, actions: [accessLink, signOut] };
const others = LEA.extensions.slice(1);

/** Whether the API of the first extension still answers, and the people asked about. */
let answers = true;
let read: (string | null)[] = [];

const worker = mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getReadEnvironmentEngineMockHandler(engine),
  getReadEnvironmentHealthMockHandler(
    healthFrom({
      state: "up",
      revision: 31,
      runs: {},
      counts: "active",
      recent: null,
      workflows: 0,
    }),
  ),
  getReadEnvironmentTablesMockHandler({ ...tables, tables: [clients] }),
  getListEnvironmentRowsMockHandler({ rows: [row, { ...row, id: "karim" }], total: 2 }),
  getReadPersonExtensionsMockHandler(async ({ request }) => {
    read.push(new URL(request.url).searchParams.get("id"));
    return answers
      ? { ...LEA, extensions: [twoActions, ...others] }
      : { ...LEA, extensions: others, unanswered: ["Shop"] };
  }),
  getActOnPersonMockHandler(async ({ request }) => {
    const { action } = await request.json();
    return action === accessLink.key ? DONE : { status: null, detail: null, copy: null };
  }),
);

beforeEach(() => {
  answers = true;
  read = [];
});

async function openExtensions() {
  await browser.viewport(1270, 800);
  const screen = await renderApp(
    "/projects/boutique/environments/production/database?table=clients",
  );
  await screen.getByRole("button", { name: "Ouvrir la ligne lea" }).click();
  const panel = screen.getByRole("region", { name: "Ligne lea" });
  await panel.getByRole("button", { name: "Extensions" }).click();
  const run = async (name: string) => {
    await panel.getByRole("button", { name }).click();
    await screen.getByRole("alertdialog").getByRole("button", { name }).click();
    await expect.element(screen.getByRole("alertdialog")).not.toBeInTheDocument();
  };
  const link = panel.getByRole("textbox", { name: /a donné à copier/ });
  return { screen, panel, run, link };
}

describe("the card of an extension, while the row stays open", () => {
  it("keeps the link when its API stops answering, open and in its place", async () => {
    const { panel, run, link } = await openExtensions();
    await expect.element(panel.getByText("Mot de passe choisi")).toBeVisible();
    answers = false;
    await run("Créer un lien d'accès");

    await expect.element(panel.getByText(/Pas de réponse de Shop/)).toBeVisible();
    await expect.element(link).toBeVisible();
    await expect.element(link).toHaveValue(LINK);
    await expect.element(link).toHaveFocus();
  });

  it("keeps the link under the other sides of the row", async () => {
    const { panel, run, link } = await openExtensions();
    await run("Créer un lien d'accès");
    await panel.getByRole("button", { name: "Formulaire" }).click();
    await expect.element(link).not.toBeInTheDocument();
    await panel.getByRole("button", { name: "Extensions" }).click();

    await expect.element(link).toHaveValue(LINK);
  });

  it("keeps the link when another action is asked, given up or run", async () => {
    const { screen, panel, run, link } = await openExtensions();
    await run("Créer un lien d'accès");
    const other = panel.getByRole("button", { name: "Déconnecter" });
    await other.click();
    await screen.getByRole("alertdialog").getByRole("button", { name: "Annuler" }).click();
    await expect.element(other).toHaveFocus();

    await run("Déconnecter");

    await expect.element(panel.getByText("C'est fait")).toBeVisible();
    await expect.element(link).toHaveValue(LINK);
    await expect
      .element(panel.getByRole("button", { name: "Créer un lien d'accès" }))
      .not.toBeInTheDocument();
    // Each action read the row again: one still on its way would be counted by the next test.
    await expect.poll(() => read).toHaveLength(3);
  });

  it("keeps the dialog that says an action may have run", async () => {
    const lost = { statusCode: 424, problem: "unreachable", message: "down" };
    worker.use(http.post("*/people/actions", () => HttpResponse.json(lost, { status: 424 })));
    const { screen, panel } = await openExtensions();
    await panel.getByRole("button", { name: "Déconnecter" }).click();
    answers = false;
    const dialog = screen.getByRole("alertdialog");
    await dialog.getByRole("button", { name: "Déconnecter" }).click();

    await expect.poll(() => read).toHaveLength(2);
    await expect.element(dialog.getByRole("alert")).toMatchTextContent(/peut-être été faite/);
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect.element(panel.getByText(/Pas de réponse de Shop/)).toBeVisible();
    await expect.element(panel.getByText("Mot de passe choisi")).toBeVisible();
  });

  it("asks nothing about another row until that side is opened on it", async () => {
    const { screen, panel } = await openExtensions();
    await expect.element(panel.getByText("Mot de passe choisi")).toBeVisible();
    await panel.getByRole("button", { name: "Formulaire" }).click();
    await screen.getByRole("button", { name: "Ouvrir la ligne karim" }).click();
    const other = screen.getByRole("region", { name: "Ligne karim" });
    await expect.element(other.getByRole("textbox", { name: "prenom" })).toBeVisible();
    expect(read).toEqual(["lea"]);

    await other.getByRole("button", { name: "Extensions" }).click();

    await expect.poll(() => read).toEqual(["lea", "karim"]);
  });
});
