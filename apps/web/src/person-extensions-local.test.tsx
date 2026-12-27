import "./styles.css";
import { ADMIN_FEATURES } from "@repo/schemas";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { keepLocalKey } from "#src/lib/local/key";
import { forgetLocal } from "#src/lib/local/relay";
import { basicAuth, clients, DONE, LEA, LINK, row } from "#src/person-extensions.fixture";
import {
  engine,
  LOCAL,
  MAIN_API,
  meta,
  project,
  PROJECT,
  tables,
  workflows,
} from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const ADMIN = "http://localhost:3000/admin/v1";
const deployments = [
  { applicationId: MAIN_API, url: "http://localhost:3000", connected: true, keySetAt: null },
];

/** Boutique, whose Local this browser reads. */
const boutique = ({ isProtected = false } = {}) =>
  getListProjectsMockHandler({
    projects: [
      {
        ...project,
        environments: project.environments.map((each) =>
          each.id === LOCAL
            ? { ...each, protected: isProtected, readByBrowser: true, deployments }
            : each,
        ),
      },
    ],
  });

/** What the API of the machine answers, by path. */
const answers: Record<string, object> = {
  meta: {
    ...meta,
    revision: 31,
    features: ADMIN_FEATURES,
    app: { id: "api" },
  },
  engine,
  workflows,
  tables: { ...tables, tables: [clients] },
  "tables/clients/rows": { rows: [row], total: 1 },
  "people/extensions": { person: LEA.person, extensions: [basicAuth] },
};

const worker = mockApi(
  boutique(),
  http.get(`${ADMIN}/*`, ({ request }) => {
    const answer = answers[new URL(request.url).pathname.slice("/admin/v1/".length)];
    return answer === undefined
      ? HttpResponse.json({ message: "Nothing here" }, { status: 404 })
      : HttpResponse.json(answer);
  }),
  http.post(`${ADMIN}/people/actions`, () => HttpResponse.json(DONE)),
);

beforeEach(() => {
  localStorage.clear();
  forgetLocal();
  keepLocalKey(PROJECT, LOCAL, "a-local-admin-key-of-forty-characters-xx");
});

async function openExtensions() {
  const screen = await renderApp("/projects/boutique/environments/local/database?table=clients");
  await screen.getByRole("button", { name: "Ouvrir la ligne lea" }).click();
  const panel = screen.getByRole("region", { name: "Ligne lea" });
  await panel.getByRole("button", { name: "Extensions" }).click();
  return { screen, panel };
}

const actButton = { name: "Créer un lien d'accès" };

describe("the extensions of Local on a person", () => {
  it("runs an action without saying that it is noted: the tool never hears of it", async () => {
    const { screen, panel } = await openExtensions();
    await panel.getByRole("button", actButton).click();
    const dialog = screen.getByRole("alertdialog");
    await expect.element(dialog.getByText(/Qui l'ouvre entre dans son compte/)).toBeVisible();
    await expect.element(dialog.getByText(/noté à votre nom/)).not.toBeInTheDocument();
    await dialog.getByRole("button", actButton).click();

    await expect.element(panel.getByRole("textbox")).toHaveValue(LINK);
    await expect.element(panel.getByText(/l'activité de l'outil/)).not.toBeInTheDocument();
  });

  it("greys the actions of a protected Local, and says that nobody runs them there", async () => {
    worker.use(boutique({ isProtected: true }));
    const { panel } = await openExtensions();

    await expect.element(panel.getByRole("button", actButton)).toBeDisabled();
    await expect.element(panel.getByText(/n'y agissent sur personne/)).toBeVisible();
  });
});
