// What a reader is shown (ADR 0066): the pages with what they hold, and none of the controls the
// API would refuse them. Each screen is read twice, as a developer then as a reader: a control
// looked for under a wrong name would fail for the developer.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import {
  getListEnvironmentRowsMockHandler,
  getListProjectsMockHandler,
  getReadEnvironmentRunMockHandler,
  getReadEnvironmentEngineMockHandler,
  getReadEnvironmentPlanMockHandler,
  getReadEnvironmentStepMockHandler,
  getReadEnvironmentTablesMockHandler,
} from "#src/api/generated/api.msw";
import {
  engine,
  health,
  linkedRepository,
  localRepository,
  MAIN_API,
  orderRows,
  project,
  run,
  RUN,
  signedIn,
  step,
  tables,
} from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const HEAD = localRepository.workspace!.branches[0]!.head;
const FUNCTION = "order-total.ts";

const worker = mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getReadEnvironmentEngineMockHandler(engine),
  getReadEnvironmentTablesMockHandler(tables),
  getListEnvironmentRowsMockHandler(orderRows),
  getReadEnvironmentRunMockHandler({ ...run, status: "running", finishedAt: null }),
  getReadEnvironmentStepMockHandler(step),
  // An API that knows the workflow of the run, recent enough to act on it.
  getReadEnvironmentPlanMockHandler({
    applications: [
      {
        applicationId: MAIN_API,
        source: "live",
        readAt: "2026-11-12T09:00:00.000Z",
        plan: {
          id: "api",
          port: 3000,
          serves: { root: true, modules: [] },
          workflows: [
            {
              slug: "fulfill-order",
              name: "fulfill-order",
              version: 1,
              inRequest: false,
              versions: [
                {
                  version: 1,
                  trigger: { type: "event", event: "order.created" },
                  emits: [],
                  waits: [],
                },
              ],
            },
          ],
          events: [],
        },
      },
    ],
  }),
  http.get("*/projects/:projectId/environments/:environmentId/health", () =>
    HttpResponse.json({
      ...health,
      applications: health.applications.map((application) => ({ ...application, revision: 10 })),
    }),
  ),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(linkedRepository)),
  http.get("*/projects/:projectId/repository/index", () =>
    HttpResponse.json({ branch: "main", head: HEAD, truncated: false, elements: [], problems: [] }),
  ),
  http.get("*/projects/:projectId/repository/tree", () =>
    HttpResponse.json({
      branch: "main",
      path: "",
      entries: [{ name: FUNCTION, path: FUNCTION, type: "file", size: 12 }],
    }),
  ),
  http.get("*/projects/:projectId/repository/drafts/file", () =>
    HttpResponse.json({ statusCode: 404, problem: "not_found" }, { status: 404 }),
  ),
  http.get("*/projects/:projectId/repository/file", () =>
    HttpResponse.json({
      branch: "main",
      path: FUNCTION,
      sha: "a".repeat(40),
      commit: HEAD,
      size: 26,
      encoding: "utf-8",
      content: "export const total = 42;\n",
    }),
  ),
);

type Screen = Awaited<ReturnType<typeof renderApp>>;

const as = (role: "admin" | "developer" | "reader") =>
  worker.use(
    http.get("*/session", () =>
      HttpResponse.json({ ...signedIn, account: { ...signedIn.account, role } }),
    ),
  );

const button = (name: string | RegExp) => (screen: Screen) =>
  screen.getByRole("button", { name }).first();
const region = (name: string) => (screen: Screen) => screen.getByRole("region", { name });

const base = "/projects/boutique";

/** A screen: what it holds, for everyone, and what changes it, for those who write. */
const screens = [
  {
    name: "the settings of a project",
    path: `${base}/settings`,
    holds: (screen: Screen) => screen.getByRole("form", { name: "Projet" }),
    writes: [button("Enregistrer"), region("Zone de danger")],
  },
  {
    name: "the repository of a project",
    path: `${base}/settings?tab=repository`,
    holds: (screen: Screen) => screen.getByText(/equipe\/boutique/).first(),
    writes: [button("Récupérer maintenant"), button("Remplacer le jeton"), button("Enregistrer")],
  },
  {
    name: "the settings of an environment",
    path: `${base}/environments/production/settings`,
    holds: (screen: Screen) => screen.getByRole("textbox", { name: "Adresse" }).first(),
    writes: [button("Enregistrer")],
  },
  {
    name: "the rows of a table",
    path: `${base}/environments/local/database?table=orders`,
    holds: (screen: Screen) => screen.getByRole("table"),
    writes: [
      button("Ajouter une ligne"),
      button("Importer"),
      (screen: Screen) => screen.getByRole("checkbox").first(),
    ],
  },
  {
    name: "the home of the editor",
    path: `${base}/editor`,
    holds: (screen: Screen) => screen.getByRole("region", { name: "Branche main" }),
    writes: [
      button(/^Changements/),
      button("Nouveau fichier"),
      button("Nouveau workflow"),
      button("Nouvelle page"),
      region("Créer"),
    ],
  },
  {
    name: "a run",
    path: `${base}/environments/local/runs/${RUN}`,
    holds: (screen: Screen) => screen.getByRole("heading", { level: 1 }),
    writes: [button("Mettre en pause"), button("Annuler le run")],
  },
];

describe("a reader", () => {
  it.each(screens)("reads $name without what changes it", async ({ path, holds, writes }) => {
    await page.viewport(1440, 900);
    as("reader");
    const screen = await renderApp(path);
    await expect.element(holds(screen)).toBeVisible();
    await expect.element(screen.getByText("Lecture seule", { exact: true })).toBeVisible();
    await expect.poll(() => screen.queryClient.isFetching()).toBe(0);
    for (const write of writes) expect(write(screen).elements()).toEqual([]);
  });

  it.each(screens)("is alone in it: a developer changes $name", async ({ path, holds, writes }) => {
    await page.viewport(1440, 900);
    as("developer");
    const screen = await renderApp(path);
    await expect.element(holds(screen)).toBeVisible();
    for (const write of writes) await expect.element(write(screen)).toBeVisible();
    expect(screen.getByText("Lecture seule", { exact: true }).elements()).toEqual([]);
  });

  it.each(["developer", "reader"] as const)(
    "with no application read here, only who writes is told how to add one: %s",
    async (role) => {
      as(role);
      worker.use(
        getReadEnvironmentPlanMockHandler({ applications: [] }),
        getListProjectsMockHandler({
          projects: [
            {
              ...project,
              environments: project.environments.map((environment) => ({
                ...environment,
                deployments: [],
              })),
            },
          ],
        }),
      );
      const screen = await renderApp(`${base}/environments/local/events`);
      await expect
        .element(screen.getByRole("heading", { name: /Aucune application n'est reliée/ }))
        .toBeVisible();
      const writes = role === "developer" ? 1 : 0;
      expect(screen.getByRole("link", { name: "Relier une application" }).elements()).toHaveLength(
        writes,
      );
      expect(screen.getByText(/Ajoutez l'adresse/).elements()).toHaveLength(writes);
    },
  );

  it("reads the fields of the settings, and types in none", async () => {
    as("reader");
    const screen = await renderApp(`${base}/settings`);
    const form = screen.getByRole("form", { name: "Projet" });
    await expect.element(form.getByRole("textbox", { name: "Nom" })).toHaveValue(project.name);
    const fields = form.getByRole("textbox").elements();
    expect(fields.length).toBeGreaterThan(1);
    for (const field of fields) expect(field.matches(":disabled")).toBe(true);
  });

  it("opens a file whose code does not change", async () => {
    as("reader");
    const screen = await renderApp(`${base}/editor?path=${FUNCTION}`);
    await expect.element(screen.getByText(/total/).first()).toBeVisible();
    await expect
      .poll(() => screen.container.ownerDocument.querySelector(".cm-content")?.textContent)
      .toContain("total");
    screen.container.ownerDocument.querySelector<HTMLElement>(".cm-content")!.focus();
    await userEvent.keyboard("typed");
    expect(screen.container.ownerDocument.querySelector(".cm-content")!.textContent).not.toContain(
      "typed",
    );
  });

  it("is told nothing of its role outside the projects", async () => {
    as("reader");
    const screen = await renderApp("/account");
    // Their own account stays theirs to change.
    await screen.getByRole("button", { name: "Modifier Nom" }).click();
    await expect.element(screen.getByLabelText("Nom", { exact: true })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Enregistrer le nom" })).toBeVisible();
    // The chip is in the header; "Lecture seule" is also a right of the API keys.
    expect(
      screen.getByRole("banner").getByText("Lecture seule", { exact: true }).elements(),
    ).toEqual([]);
  });
});
