// What a reader is shown (ADR 0066): the pages with what they hold, and none of the controls the
// API would refuse them. Each screen is read twice, as a developer then as a reader: a control
// looked for under a wrong name would fail for the developer.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { type Locator, page, userEvent } from "vitest/browser";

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
  healthFrom,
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
  onTheTool,
} from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const HEAD = localRepository.workspace!.branches[0]!.head;
const FUNCTION = "order-total.ts";
const DELETED = {
  path: FUNCTION,
  kind: "deleted",
  base: HEAD,
  baseSha: "a".repeat(40),
  stale: false,
  conflicted: false,
  updatedAt: "2026-12-14T10:00:00.000Z",
};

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

const TABLE = "packages/db/src/tables/orders.table.ts";
const TABLE_CODE = `import { boolean, check, index, snakeCase, sql, text, uuid } from "@repo/db/kit";

export const ordersTable = snakeCase.table(
  "orders",
  {
    id: uuid().primaryKey(),
    label: text().notNull(),
    urgent: boolean().notNull().default(false),
  },
  (table) => [index().on(table.label), check("label_set", sql\`\${table.label} <> ''\`)],
);
`;
const EVENT = "apps/api/src/orders/events/order-paid.event.ts";
const EVENT_CODE = `import { defineEvent } from "@repo/workflow";
import { z } from "zod";

export const orderPaidEvent = defineEvent("order.paid", z.object({ amount: z.int() }));
`;

/** The branch gives this text for the file opened. */
const fileIs = (path: string, content: string) =>
  worker.use(
    http.get("*/projects/:projectId/repository/file", () =>
      HttpResponse.json({
        branch: "main",
        path,
        sha: "a".repeat(40),
        commit: HEAD,
        size: content.length,
        encoding: "utf-8",
        content,
      }),
    ),
  );

/** The API deployed in Local alone: Production lacks its address. */
const undeployed = () =>
  worker.use(
    getListProjectsMockHandler({
      projects: [
        {
          ...project,
          environments: project.environments.map((environment) =>
            environment.slug === "production" ? { ...environment, deployments: [] } : environment,
          ),
        },
      ],
    }),
  );

/** The API of the environments refuses its key. */
const refused = () =>
  worker.use(
    http.get("*/projects/:projectId/environments/:environmentId/health", () =>
      HttpResponse.json(healthFrom({ state: "refused", message: "401" })),
    ),
  );

/** Greyed for a reader and rightly so: the branch chosen, a field, and the first page has none before. */
const GREYED = ["Aucune branche", "Page précédente"];

/** The other greyed buttons, those of a choice aside: it is a field, which keeps its value. */
const greyed = (screen: Screen) =>
  screen
    .getByRole("button")
    .elements()
    .filter(
      (button) =>
        button.matches(":disabled, [aria-disabled=true]") && !button.hasAttribute("aria-pressed"),
    )
    .map((button) => button.getAttribute("aria-label") ?? button.textContent)
    .filter((name) => name === null || !GREYED.includes(name));

const link = (name: string | RegExp) => (screen: Screen) =>
  screen.getByRole("link", { name }).first();

interface Place {
  name: string;
  path: string;
  /** What the API answers there. */
  before?: () => void;
  holds: (screen: Screen) => Locator;
  writes: ((screen: Screen) => Locator)[];
  /** What only an admin does there (ADR 0039): a developer is not offered it either. */
  admins?: ((screen: Screen) => Locator)[];
}

/** A screen: what it holds, for everyone, and what changes it, for those who write. */
const screens: Place[] = [
  {
    name: "the settings of a project",
    path: `${base}/settings`,
    holds: (screen: Screen) => screen.getByRole("form", { name: "Projet" }),
    writes: [button("Enregistrer")],
    admins: [region("Zone de danger")],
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
    name: "the settings of an environment the tool deploys",
    path: `${base}/environments/local/settings`,
    before: () => worker.use(getListProjectsMockHandler({ projects: [onTheTool(project)] })),
    holds: (screen: Screen) => screen.getByRole("textbox", { name: "Nom" }),
    writes: [button("Enregistrer"), button("Ajouter une variable")],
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
    holds: (screen: Screen) => screen.getByRole("region", { name: "Documentation" }),
    writes: [button(/^Changements/), button("Nouveau fichier"), button("Nouvelle page")],
  },
  {
    name: "a run",
    path: `${base}/environments/local/runs/${RUN}`,
    holds: (screen: Screen) => screen.getByRole("heading", { level: 1 }),
    writes: [button("Mettre en pause"), button("Annuler le run")],
  },
  {
    name: "a run whose code is gone",
    path: `${base}/environments/local/runs/${RUN}`,
    before: () =>
      worker.use(getReadEnvironmentRunMockHandler({ ...run, status: "blocked", finishedAt: null })),
    holds: (screen) => screen.getByRole("heading", { level: 1 }),
    writes: [button(/^Restaurer le code/)],
  },
  {
    name: "the form of a table",
    path: `${base}/editor?path=${TABLE}`,
    before: () => fileIs(TABLE, TABLE_CODE),
    holds: (screen) => screen.getByRole("table", { name: /orders/ }),
    writes: [
      button("Ajouter une colonne"),
      button("Ajouter une contrainte sur la ligne"),
      button("Ajouter une unicité ou un index"),
      button("Retirer la colonne label"),
      button("Type de label"),
      button("Valeur par défaut de urgent"),
      button("Contraintes de label"),
      button("Ajouter une option à label"),
      button(/^Retirer.*label_set/),
    ],
  },
  {
    name: "the form of an event",
    path: `${base}/editor?path=${EVENT}`,
    before: () => fileIs(EVENT, EVENT_CODE),
    holds: (screen) => screen.getByRole("table", { name: "Charge utile" }),
    writes: [
      button("Ajouter un champ"),
      button("Retirer le champ amount"),
      button("Contraintes de amount"),
      (screen) => screen.getByRole("textbox", { name: "Nom du champ 1" }),
    ],
  },
  {
    name: "a file a draft deletes",
    path: `${base}/editor?path=${FUNCTION}`,
    before: () =>
      worker.use(
        http.get("*/projects/:projectId/repository/drafts", () =>
          HttpResponse.json({ branch: "main", head: HEAD, drafts: [DELETED] }),
        ),
        http.get("*/projects/:projectId/repository/drafts/file", () =>
          HttpResponse.json({ ...DELETED, branch: "main", content: null }),
        ),
      ),
    holds: (screen) => screen.getByText("Ce fichier sera supprimé au prochain commit."),
    writes: [button("Garder le fichier")],
  },
  {
    name: "the overview of a project with an address missing",
    path: base,
    before: undeployed,
    holds: (screen) => screen.getByText("Sans application").first(),
    writes: [link("Ajouter l'adresse de API principale dans Production")],
  },
  {
    name: "the dashboard of an environment whose key is refused",
    path: `${base}/environments/local`,
    before: refused,
    holds: (screen) => screen.getByRole("alert").getByRole("heading"),
    writes: [(screen) => screen.getByRole("alert").getByRole("link").first()],
  },
  {
    name: "an application whose key is refused",
    path: `${base}/environments/local/apps/api`,
    before: refused,
    holds: (screen) => screen.getByRole("heading", { level: 1 }),
    writes: [link(/^Remplacer la clé/)],
  },
  {
    name: "an application not deployed",
    path: `${base}/environments/production/apps/api`,
    before: undeployed,
    holds: (screen) => screen.getByRole("heading", { level: 1 }),
    writes: [link("Ajouter son adresse")],
  },
];

describe("a reader", () => {
  it.each(screens)(
    "reads $name without what changes it",
    async ({ path, before, holds, writes, admins = [] }) => {
      await page.viewport(1440, 900);
      before?.();
      as("reader");
      const screen = await renderApp(path);
      await expect.element(holds(screen)).toBeVisible();
      await expect.poll(() => screen.queryClient.isFetching()).toBe(0);
      for (const write of [...writes, ...admins]) expect(write(screen).elements()).toEqual([]);
      expect(greyed(screen)).toEqual([]);
      // Said once, as a row of the Activity menu of the header.
      await screen.getByRole("button", { name: /^Activité/ }).click();
      await expect.element(screen.getByRole("group", { name: "Lecture seule" })).toBeVisible();
    },
  );

  it.each(screens)(
    "is alone in it: a developer changes $name",
    async ({ path, before, holds, writes, admins = [] }) => {
      await page.viewport(1440, 900);
      before?.();
      as("developer");
      const screen = await renderApp(path);
      await expect.element(holds(screen)).toBeVisible();
      for (const write of writes) await expect.element(write(screen)).toBeVisible();
      await expect.poll(() => screen.queryClient.isFetching()).toBe(0);
      for (const write of admins) expect(write(screen).elements()).toEqual([]);
      expect(screen.getByRole("group", { name: "Lecture seule" }).elements()).toEqual([]);
    },
  );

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
        .element(screen.getByRole("heading", { name: "Aucune application dans Local" }))
        .toBeVisible();
      const writes = role === "developer" ? 1 : 0;
      const card = screen.getByRole("main").getByRole("status");
      expect(
        card.getByRole("link", { name: "Réglages de l'environnement" }).elements(),
      ).toHaveLength(writes);
    },
  );

  it.each([
    ["developer", 1],
    ["reader", 0],
  ] as const)("has no menu of a column that would be empty: %s", async (role, shown) => {
    // A narrow card puts the buttons of a column in one menu.
    await page.viewport(1100, 900);
    fileIs(TABLE, TABLE_CODE);
    as(role);
    const screen = await renderApp(`${base}/editor?path=${TABLE}`);
    const columns = screen.getByRole("table", { name: /orders/ });
    // Both roles see the table: without waiting for it, a reader would pass before it shows.
    await expect.element(columns).toBeVisible();
    await expect
      .element(columns.getByRole("columnheader", { name: "Contraintes" }))
      .not.toBeInTheDocument();
    await expect
      .poll(() => columns.getByRole("button", { name: "Actions de label" }).elements())
      .toHaveLength(shown);
  });

  it("reads the fields of the settings, and types in none", async () => {
    as("reader");
    const screen = await renderApp(`${base}/settings`);
    const form = screen.getByRole("form", { name: "Projet" });
    await expect.element(form.getByRole("textbox", { name: "Nom" })).toHaveValue(project.name);
    const fields = form.getByRole("textbox").elements();
    expect(fields.length).toBeGreaterThan(1);
    for (const field of fields) expect(field.matches(":disabled")).toBe(true);
  });

  it("sees the look of the project, with nothing to choose", async () => {
    as("reader");
    const screen = await renderApp(`${base}/settings`);
    const form = screen.getByRole("form", { name: "Projet" });
    await expect.element(form.getByRole("region", { name: "Apparence" })).toBeVisible();
    expect(form.getByRole("radio").elements()).toEqual([]);
    expect(form.getByRole("button").elements()).toEqual([]);
  });

  it.each([
    ["developer", 1],
    ["reader", 0],
  ] as const)("is told of no shortcut that writes: %s", async (role, shown) => {
    as(role);
    const screen = await renderApp(base);
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    await userEvent.keyboard("?");
    const sheet = screen.getByRole("dialog");
    await expect.element(sheet.getByText("Ctrl F", { exact: true })).toBeVisible();
    expect(sheet.getByText("Ctrl S", { exact: true }).elements()).toHaveLength(shown);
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
