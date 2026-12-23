import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";

import {
  getListEnvironmentRunsMockHandler,
  getListEnvironmentWorkflowsMockHandler,
  getListHiddenStatsMockHandler,
  getListProjectsMockHandler,
  getReadEnvironmentEngineMockHandler,
  getReadEnvironmentHealthMockHandler,
  getReadEnvironmentPlanMockHandler,
  getReadEnvironmentRunFacetsMockHandler,
  getReadEnvironmentRunMockHandler,
  getReadEnvironmentRunStatsMockHandler,
  getReadEnvironmentVariablesMockHandler,
} from "#src/api/generated/api.msw";
import type {
  AdminRunFacets,
  AdminRunStats,
  EnvironmentHealth,
  EnvironmentPlan,
  Project,
} from "#src/api/generated/api.schemas";
import { POLL_MS } from "#src/lib/polling";
import {
  engine,
  health,
  LOCAL,
  MAIN_API,
  onTheTool,
  PRODUCTION,
  project,
  run,
  runs,
  workflows,
} from "#src/test-fixtures";
import { mockApi, pollingClock, renderApp } from "#src/testing";

const SHIPPING = "0198f0b2-0000-7000-8000-0000000000e1";
const SITE = "0198f0b2-0000-7000-8000-0000000000e2";

/** Boutique: its API and Expéditions deployed in Local, its site in Production only. */
const boutique: Project = {
  ...project,
  applications: [
    ...project.applications,
    {
      id: SHIPPING,
      slug: "shipping",
      name: "Expéditions",
      type: "api",
      group: null,
      missingSince: null,
      upcoming: false,
    },
    {
      id: SITE,
      slug: "site",
      name: "Site",
      type: "web",
      group: null,
      missingSince: null,
      upcoming: false,
    },
  ],
  environments: project.environments.map((environment) =>
    environment.id === LOCAL
      ? {
          ...environment,
          deployments: [
            ...environment.deployments,
            {
              applicationId: SHIPPING,
              url: "http://localhost:3001",
              connected: true,
              keySetAt: null,
            },
          ],
        }
      : environment,
  ),
};

/** Local: its API answers, Expéditions refuses its key; a workflow late, three runs failed. */
const local: EnvironmentHealth = {
  ...health,
  applications: [
    health.applications[0]!,
    {
      applicationId: SHIPPING,
      state: "refused",
      message: "The admin API refuses this key (HTTP 401)",
      self: null,
      revision: null,
      http: null,
      figures: null,
    },
  ],
  environment: {
    ...(health.environment as Extract<EnvironmentHealth["environment"], { state: "up" }>),
    overdue: {
      runs: 1,
      oldest: "2026-11-10T08:00:00.000Z",
      workflows: [{ slug: "send-invoice", runs: 1, oldest: "2026-11-10T08:00:00.000Z" }],
    },
  },
};

/** Local, read by an API of revision 3: it counts the runs of a window by workflow. */
const revision3: EnvironmentHealth = {
  ...local,
  environment: {
    ...(local.environment as Extract<typeof local.environment, { state: "up" }>),
    revision: 3,
  },
};

/** Local, read by an API of revision 8: it counts its runs by the hour. */
const revision8: EnvironmentHealth = {
  ...local,
  environment: {
    ...(local.environment as Extract<typeof local.environment, { state: "up" }>),
    revision: 8,
  },
};

const FROM = "2026-11-09T13:00:00.000Z";
const BUCKETS = Array.from({ length: 24 }, (_, index) =>
  new Date(Date.parse(FROM) + index * 3_600_000).toISOString(),
);
const hours = (values: Record<number, number> = {}) =>
  BUCKETS.map((_, index) => values[index] ?? 0);

/** The last 24 hours by the hour: label-order is not API principale's. */
const day: AdminRunStats = {
  from: FROM,
  to: "2026-11-10T12:30:00.000Z",
  bucket: "1h",
  buckets: BUCKETS,
  workflows: [
    {
      slug: "fulfill-order",
      completed: hours({ 3: 10 }),
      failed: hours({ 3: 2 }),
      cancelled: hours(),
      unfinished: hours(),
    },
    {
      slug: "ship-order",
      completed: hours({ 20: 6 }),
      failed: hours({ 21: 1 }),
      cancelled: hours(),
      unfinished: hours(),
    },
    {
      slug: "label-order",
      completed: hours({ 5: 40 }),
      failed: hours({ 5: 9 }),
      cancelled: hours(),
      unfinished: hours(),
    },
  ],
};

/** What API principale says it runs: two workflows; Expéditions describes none here. */
const apiPlan: EnvironmentPlan = {
  applications: [
    {
      applicationId: MAIN_API,
      source: "live",
      readAt: "2026-11-12T09:00:00.000Z",
      plan: {
        id: "api",
        port: 3000,
        serves: { root: true, modules: [] },
        workflows: ["fulfill-order", "ship-order"].map((slug) => ({
          slug,
          name: slug,
          version: 1,
          inRequest: false,
          versions: [
            { version: 1, trigger: { type: "event", event: "order.paid" }, emits: [], waits: [] },
          ],
        })),
        events: [{ name: "order.paid", label: null }],
      },
    },
  ],
};

const worker = mockApi(
  getListProjectsMockHandler({ projects: [boutique] }),
  getReadEnvironmentHealthMockHandler(local),
  getReadEnvironmentEngineMockHandler(engine),
  getListEnvironmentWorkflowsMockHandler(workflows),
  getListEnvironmentRunsMockHandler(runs),
  getReadEnvironmentRunMockHandler(run),
);

const page = "/projects/boutique/environments/local";

describe("the dashboard of an environment", () => {
  // Web apps alone have no API: their state is on the dashboard, not a card in its place.
  it("shows web apps alone while they answer, and the card once they do not", async () => {
    const clock = pollingClock();
    let site: object = { state: "up", http: { status: 200 } };
    worker.use(
      getListProjectsMockHandler({
        projects: [
          {
            ...boutique,
            environments: boutique.environments.map((environment) =>
              environment.id === PRODUCTION
                ? {
                    ...environment,
                    deployments: [
                      {
                        applicationId: SITE,
                        url: "https://boutique.example",
                        connected: true,
                        keySetAt: null,
                      },
                    ],
                  }
                : environment,
            ),
          },
        ],
      }),
      http.get("*/projects/:projectId/environments/:environmentId/health", () =>
        HttpResponse.json({
          ...health,
          applications: [
            { applicationId: SITE, self: null, revision: null, figures: null, ...site },
          ],
          environment: { state: "none" },
        }),
      ),
    );
    const screen = await renderApp("/projects/boutique/environments/production");

    await expect.element(screen.getByRole("region", { name: "Santé" })).toBeVisible();
    expect(screen.getByRole("heading", { name: /Production/, level: 2 }).elements()).toEqual([]);

    site = { state: "unreachable", http: null };
    clock.advance(POLL_MS.environment);

    await expect
      .element(screen.getByRole("heading", { name: "Production ne répond pas" }))
      .toBeVisible();
  });

  it("is also reached by the address its sidebar name suggests, /dashboard", async () => {
    const screen = await renderApp(`${page}/dashboard`);

    await expect
      .element(screen.getByRole("heading", { name: "Tableau de bord", level: 1 }))
      .toBeVisible();
    expect(screen.router.state.location.pathname).toBe(page);
  });

  it("says how the environment does: its applications, its failures and the workflows that failed, what is late", async () => {
    const screen = await renderApp(page);
    const band = screen.getByRole("region", { name: "Santé" });

    await expect.element(band.getByText("1 sur 2 répondent")).toBeVisible();
    // Its title on a line of 30 px: it stays put from page to page.
    const title = screen.getByRole("heading", { name: "Tableau de bord", level: 1 }).element();
    expect(title.getBoundingClientRect().height).toBeCloseTo(30, 0);
    await expect.element(band.getByText("2 en 24 h")).toBeVisible();
    await expect.element(band.getByText("1 run en retard")).toBeVisible();
    await expect.element(band.getByText("send-invoice")).toBeVisible();
    await expect
      .element(band.getByRole("link", { name: "Tous les échecs" }))
      .toHaveAttribute("href", "/projects/boutique/environments/local/runs?status=failed");
  });

  it("names the variables an application lacks, never a value, and says nothing when none is missing", async () => {
    worker.use(
      getReadEnvironmentVariablesMockHandler({
        branch: "main",
        applications: [
          {
            applicationId: MAIN_API,
            state: "checked",
            declared: 4,
            missing: ["STRIPE_KEY", "SMTP_URL"],
          },
          { applicationId: SHIPPING, state: "checked", declared: 2, missing: [] },
        ],
      }),
    );
    const screen = await renderApp(page);
    const section = screen.getByRole("region", { name: "Variables" });

    await expect
      .element(
        section.getByText(
          "Une application n’a pas de valeur pour des variables que son code attend.",
        ),
      )
      .toBeVisible();
    await expect
      .element(section.getByText(/n’a pas de valeur pour STRIPE_KEY et SMTP_URL/))
      .toBeVisible();
    // The one with nothing missing is not named.
    expect(section.getByText(/Expéditions/).elements()).toEqual([]);
  });

  it("says nothing of variables when none is missing", async () => {
    worker.use(
      getReadEnvironmentVariablesMockHandler({
        branch: "main",
        applications: [{ applicationId: MAIN_API, state: "checked", declared: 4, missing: [] }],
      }),
    );
    const screen = await renderApp(page);

    await expect.element(screen.getByRole("region", { name: "Santé" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Variables" }).elements()).toEqual([]);
  });

  it("says nothing of variables when the environment cannot say which are missing", async () => {
    worker.use(
      http.get("*/projects/:projectId/environments/:environmentId/variables", () =>
        HttpResponse.json(
          { statusCode: 424, problem: "unreachable", message: "down" },
          { status: 424 },
        ),
      ),
    );
    const screen = await renderApp(page);

    await expect.element(screen.getByRole("region", { name: "Santé" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Variables" }).elements()).toEqual([]);
  });

  it("names the workflows that failed lately, a few and the count of the rest", async () => {
    worker.use(
      getListEnvironmentWorkflowsMockHandler({
        workflows: ["fulfill-order", "label-order", "send-invoice", "refund-order"].map((slug) => ({
          ...workflows.workflows[0]!,
          slug,
          recent: { hours: 24, since: null, runs: 4, failed: 1 },
        })),
      }),
    );
    const screen = await renderApp(page);

    await expect
      .element(
        screen
          .getByRole("region", { name: "Santé" })
          .getByText("fulfill-order, label-order et 2 autres"),
      )
      .toBeVisible();
  });

  it("shows each application in it: how it answers, its address, what its workflows did", async () => {
    const screen = await renderApp(page);
    const cards = screen.getByRole("region", { name: "Applications" });
    const api = cards.getByRole("listitem").nth(0);
    const shipping = cards.getByRole("listitem").nth(1);

    await expect.element(api.getByText("Répond")).toBeVisible();
    await expect.element(api.getByText("http://localhost:3000")).toBeVisible();
    await expect.element(api.getByText("12")).toBeVisible();
    await expect.element(shipping.getByText("Illisible", { exact: true })).toBeVisible();
    await expect
      .element(shipping.getByRole("link", { name: "Remplacer la clé d'Expéditions" }))
      .toHaveAttribute("href", "/projects/boutique/environments/local/settings#shipping");
    // Site is not deployed in Local: its card says so and leads to where it is added.
    await expect
      .element(cards.getByRole("listitem").nth(2).getByText("Non déployée dans Local."))
      .toBeVisible();
  });

  it("gives no address for an application of Dev, which only the tool reaches (ADR 0020)", async () => {
    worker.use(getListProjectsMockHandler({ projects: [onTheTool(boutique)] }));
    const screen = await renderApp(page);
    const cards = screen.getByRole("region", { name: "Applications" });

    await expect.element(cards.getByRole("listitem").nth(0).getByText("Répond")).toBeVisible();
    await expect.element(cards.getByText(/127\.0\.0\.1/)).not.toBeInTheDocument();
  });

  it("breaks the runs down by application, in a section that opens", async () => {
    const screen = await renderApp(page);
    const runsSection = screen.getByRole("region", { name: "Runs" });

    await runsSection.getByText("Par application").click();

    // Its active runs, then those launched and those failed in 24 h.
    const row = runsSection.getByRole("row").filter({ hasText: "API principale" });
    await expect.element(row).toHaveTextContent("API principale3122");
  });

  it("leaves the Flux to its own page, and shows no « Ressources » to come", async () => {
    const screen = await renderApp(page);
    await expect.element(screen.getByRole("region", { name: "Applications" })).toBeVisible();

    expect(screen.getByRole("region", { name: "Flux" }).elements()).toEqual([]);
    expect(screen.getByRole("region", { name: "Ressources" }).elements()).toEqual([]);
    expect(screen.getByText("Ouvrir le flux").elements()).toEqual([]);
  });

  it("counts what each API's workflows did in three tiles, each against the day before", async () => {
    const asked: URLSearchParams[] = [];
    worker.use(
      getReadEnvironmentHealthMockHandler(revision3),
      getReadEnvironmentPlanMockHandler(apiPlan),
      getReadEnvironmentRunFacetsMockHandler(({ request }): AdminRunFacets => {
        const search = new URL(request.url).searchParams;
        asked.push(search);
        // Another application's workflow counts for it, not for API principale.
        return search.get("status") === "failed"
          ? {
              status: { failed: 9 },
              workflow: { "fulfill-order": 4, "label-order": 5 },
              version: {},
            }
          : {
              status: {},
              workflow: { "fulfill-order": 7, "ship-order": 2, "label-order": 40 },
              version: {},
            };
      }),
    );
    const screen = await renderApp(page);
    const api = screen.getByRole("region", { name: "Applications" }).getByRole("listitem").nth(0);
    const tile = (label: string) =>
      api.getByRole("term").filter({ hasText: label }).element().parentElement!;

    // Its 12 runs and 2 failures of the last 24 h: 9 and 4 the 24 h before.
    await expect.element(api.getByText("+3 sur la veille")).toBeVisible();
    expect(tile("Lancés 24").textContent).toBe("Lancés 24 h12+3 sur la veille");
    expect(tile("Échecs 24").textContent).toBe("Échecs 24 h2−2 sur la veille");
    expect(tile("Actifs").textContent).toBe("Actifs3en ce moment");
    // Fewer failures than the day before: in the colour of a success.
    expect(api.getByText("−2 sur la veille").element().className).toContain(
      "text-status-completed",
    );
    await expect.element(api.getByText(/^Dernier échec /)).toBeVisible();
    // The 24 h before the last 24 h of the check, by their start.
    for (const search of asked) {
      expect(search.get("from")).toBe("2026-11-08T10:00:00.000Z");
      expect(search.get("to")).toBe("2026-11-09T10:00:00.000Z");
    }
    // The runs started, and those of them that failed.
    expect(new Set(asked.map((search) => search.get("status")))).toEqual(new Set(["failed", null]));
  });

  it("colours more failures than the day before as a failure, and says a count that did not move", async () => {
    worker.use(
      getReadEnvironmentHealthMockHandler(revision3),
      getReadEnvironmentPlanMockHandler(apiPlan),
      getReadEnvironmentRunFacetsMockHandler(({ request }) => ({
        status: {},
        workflow: {
          "fulfill-order": new URL(request.url).searchParams.get("status") === "failed" ? 1 : 12,
        },
        version: {},
      })),
    );
    const screen = await renderApp(page);
    const api = screen.getByRole("region", { name: "Applications" }).getByRole("listitem").nth(0);

    // The runs started: as many as the day before, in neither colour.
    await expect.element(api.getByText("comme la veille")).toBeVisible();
    expect(api.getByText("comme la veille").element().className).not.toContain("status");
    expect(api.getByText("+1 sur la veille").element().className).toContain("text-status-failed");
  });

  it("compares with nothing when the project cannot count the runs of a window: before revision 3", async () => {
    let read = false;
    worker.use(
      getReadEnvironmentPlanMockHandler(apiPlan),
      http.get("*/projects/:projectId/environments/:environmentId/runs/facets", () => {
        read = true;
        return HttpResponse.json({ status: {}, workflow: {}, version: {} });
      }),
    );
    const screen = await renderApp(page);
    const api = screen.getByRole("region", { name: "Applications" }).getByRole("listitem").nth(0);

    await expect.element(api.getByText("en ce moment")).toBeVisible();
    expect(api.getByText(/la veille/).elements()).toEqual([]);
    expect(read).toBe(false);
  });

  it("compares with nothing when the counts of the day before cannot be read", async () => {
    worker.use(
      getReadEnvironmentHealthMockHandler(revision3),
      getReadEnvironmentPlanMockHandler(apiPlan),
      http.get("*/projects/:projectId/environments/:environmentId/runs/facets", () =>
        HttpResponse.json({ statusCode: 502, message: "down" }, { status: 502 }),
      ),
    );
    const screen = await renderApp(page);
    const api = screen.getByRole("region", { name: "Applications" }).getByRole("listitem").nth(0);

    await expect.element(api.getByText("12")).toBeVisible();
    expect(api.getByText(/la veille/).elements()).toEqual([]);
  });

  // S1 (campaign 3, scenario 21): a project of revision 22 to 24 drew 2 168 calls in its chart while
  // its tiles said 0, since the tiles count calls from revision 25 only.
  it.each([
    [22, true],
    [24, true],
    [25, false],
    [27, false],
  ])("says the tiles leave out the calls of a project of revision %i", async (revision, said) => {
    worker.use(
      getReadEnvironmentHealthMockHandler({
        ...revision8,
        environment: {
          ...(revision8.environment as Extract<typeof revision8.environment, { state: "up" }>),
          revision,
        },
      }),
      getReadEnvironmentPlanMockHandler(apiPlan),
      getReadEnvironmentRunStatsMockHandler(day),
    );
    const screen = await renderApp(page);

    await expect.element(screen.getByRole("heading", { name: "Graphiques" })).toBeVisible();
    expect(screen.getByText(/ne comptent que les runs/).elements()).toHaveLength(said ? 1 : 0);
  });

  it("draws each API's runs by the hour from revision 8, its counts each a way to its runs (P6 A)", async () => {
    const facets: URL[] = [];
    worker.use(
      getReadEnvironmentHealthMockHandler(revision8),
      getReadEnvironmentPlanMockHandler(apiPlan),
      getReadEnvironmentRunStatsMockHandler(day),
      http.get("*/projects/:projectId/environments/:environmentId/runs/facets", ({ request }) => {
        facets.push(new URL(request.url));
        return HttpResponse.json({ status: {}, workflow: {}, version: {} });
      }),
    );
    const screen = await renderApp(page);
    const api = screen.getByRole("region", { name: "Applications" }).getByRole("listitem").nth(0);

    // Its own workflows alone: label-order is another application's.
    const bars = api.getByRole("img", {
      name: "Runs d'API principale par heure sur 24 h : 16 terminés, 3 échoués.",
    });
    await expect.element(bars).toBeVisible();
    expect(bars.element().querySelectorAll("g")).toHaveLength(24);
    const linkOf = (name: string) =>
      new URL(api.getByRole("link", { name }).element().getAttribute("href")!, location.origin);
    const active = linkOf("3 en cours, runs d'API principale");
    expect(Object.fromEntries(active.searchParams)).toEqual({
      workflow: "fulfill-order,ship-order",
      status: "pending,running,sleeping,waiting,paused",
    });
    expect(
      Object.fromEntries(linkOf("12 lancés en 24 h, runs d'API principale").searchParams),
    ).toEqual({
      workflow: "fulfill-order,ship-order",
      since: "24h",
    });
    expect(Object.fromEntries(linkOf("2 échecs en 24 h d'API principale").searchParams)).toEqual({
      workflow: "fulfill-order,ship-order",
      status: "failed",
      since: "24h",
    });
    await expect.element(api.getByText(/^Dernier échec /)).toBeVisible();
    // No tiles, and no day before to read: the bars say when.
    expect(api.getByText(/la veille/).elements()).toEqual([]);
    expect(api.getByRole("term").elements()).toEqual([]);
    // Read again, nothing asks the day before (a read of the test before may still land first).
    facets.length = 0;
    await screen.queryClient.invalidateQueries();
    expect(facets.map(String)).toEqual([]);
  });

  it("draws an API's runs by the hour without the workflows hidden from the statistics (ADR 0022)", async () => {
    worker.use(
      getReadEnvironmentHealthMockHandler(revision8),
      getReadEnvironmentPlanMockHandler(apiPlan),
      getReadEnvironmentRunStatsMockHandler(day),
      getListHiddenStatsMockHandler({ workflows: ["ship-order"] }),
    );
    const screen = await renderApp(page);
    const api = screen.getByRole("region", { name: "Applications" }).getByRole("listitem").nth(0);

    await expect
      .element(
        api.getByRole("img", {
          name: "Runs d'API principale par heure sur 24 h : 10 terminés, 2 échoués.",
        }),
      )
      .toBeVisible();
  });

  it("leads nowhere from a count of an API at zero", async () => {
    worker.use(
      getReadEnvironmentHealthMockHandler({
        ...revision8,
        applications: [
          {
            ...health.applications[0]!,
            figures: {
              ...health.applications[0]!.figures!,
              active: 0,
              recent: { hours: 24, runs: 12, failed: 0 },
            },
          },
          ...revision8.applications.slice(1),
        ],
      }),
      getReadEnvironmentPlanMockHandler(apiPlan),
      getReadEnvironmentRunStatsMockHandler(day),
    );
    const screen = await renderApp(page);
    const api = screen.getByRole("region", { name: "Applications" }).getByRole("listitem").nth(0);
    const pills = api.getByRole("list", { name: "Runs d'API principale" });

    await expect.element(pills.getByRole("link", { name: /^12 lancés/ })).toBeVisible();
    expect(pills.getByRole("link").elements()).toHaveLength(1);
    expect(
      pills
        .getByRole("listitem")
        .elements()
        .map((item) => item.textContent),
    ).toEqual(["0en cours", "12lancés", "0échec"]);
  });

  it("keeps an API's counts when its runs by the hour cannot be read", async () => {
    worker.use(
      getReadEnvironmentHealthMockHandler(revision8),
      getReadEnvironmentPlanMockHandler(apiPlan),
      http.get("*/projects/:projectId/environments/:environmentId/stats/runs", () =>
        HttpResponse.json({ statusCode: 502, message: "down" }, { status: 502 }),
      ),
    );
    const screen = await renderApp(page);
    const api = screen.getByRole("region", { name: "Applications" }).getByRole("listitem").nth(0);

    await expect.element(api.getByText("Ses runs par heure n'ont pas pu se lire.")).toBeVisible();
    await expect.element(api.getByText("12", { exact: true })).toBeVisible();
    // Its runs cannot be filtered by its workflows without them: no link from the counts.
    expect(
      api.getByRole("list", { name: "Runs d'API principale" }).getByRole("link").elements(),
    ).toEqual([]);
  });

  it("does not tell the outbox late at 20 s: the wait is 30 s", async () => {
    const up = health.environment as Extract<EnvironmentHealth["environment"], { state: "up" }>;
    worker.use(
      getReadEnvironmentHealthMockHandler({
        ...health,
        environment: {
          ...up,
          outbox: { pending: 2, oldest: new Date(Date.now() - 20_000).toISOString() },
        },
      }),
    );
    const screen = await renderApp(page);

    await expect
      .element(screen.getByRole("region", { name: "Santé" }).getByText("rien en retard"))
      .toBeVisible();
  });

  it("keeps the dashboard when the environment could not be checked again, and says so", async () => {
    let down = false;
    worker.use(
      http.get("*/projects/:projectId/environments/:environmentId/health", () =>
        down
          ? HttpResponse.json({ statusCode: 500, message: "down" }, { status: 500 })
          : HttpResponse.json(local),
      ),
    );
    const clock = pollingClock();
    const screen = await renderApp(page);
    const band = screen.getByRole("region", { name: "Santé" });
    await expect.element(band.getByText("1 sur 2 répondent")).toBeVisible();

    down = true;
    const notice = screen
      .getByRole("status")
      .filter({ hasText: "L'état de l'environnement n'a pas pu être relu" });
    await clock.until(() => notice.query(), POLL_MS.environment);

    // Shown as it was: its health, its runs; not the panel of a dashboard that never loaded.
    await expect.element(band.getByText("1 sur 2 répondent")).toBeVisible();
    await expect.element(screen.getByRole("region", { name: "Runs" })).toBeVisible();
    expect(
      screen.getByRole("alert").filter({ hasText: "L'outil n'a pas pu vérifier" }).elements(),
    ).toEqual([]);
  });

  // First pass of the staging test of 2026-12-13: the APIs of a new project answered, the runs did
  // not read yet, and the page said both « Répond » and « Aucune API ne répond », and asked to
  // regenerate an API of revision 10 for revision 2.
  it("says the runs do not read when the APIs answer: not that none answers, nor to regenerate", async () => {
    worker.use(
      getListProjectsMockHandler({ projects: [project] }),
      getReadEnvironmentHealthMockHandler({
        ...health,
        applications: [{ ...health.applications[0]!, revision: 10, figures: null }],
        environment: { state: "unread", message: "connect ECONNREFUSED 127.0.0.1:3000" },
      }),
    );
    const screen = await renderApp(page);
    const band = screen.getByRole("region", { name: "Santé" });

    await expect.element(band.getByText("Répond")).toBeVisible();
    await expect
      .element(screen.getByRole("alert").getByText("Les runs ne se lisent pas"))
      .toBeVisible();
    await expect.element(band.getByText("Les runs ne se lisent pas en ce moment.")).toBeVisible();
    await expect
      .element(
        screen
          .getByRole("region", { name: "Applications" })
          .getByText("Ses runs ne se lisent pas en ce moment."),
      )
      .toBeVisible();
    expect(screen.getByText(/Aucune API ne répond/).elements()).toEqual([]);
    expect(screen.getByText(/Mettez à jour le code de l'outil/).elements()).toEqual([]);
  });

  // Replay of H5 (23 Dec): an API that answers but whose code has no workflow reads no run, and the
  // page said it in red: nothing is down.
  it("says there is no workflow, not an error, when the APIs answer and the code has none", async () => {
    worker.use(
      getListProjectsMockHandler({ projects: [project] }),
      getReadEnvironmentHealthMockHandler({
        ...health,
        applications: [{ ...health.applications[0]!, revision: 10, figures: null }],
        environment: { state: "unread", message: "No API of the environment answers" },
      }),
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
              workflows: [],
              events: [],
            },
          },
        ],
      }),
    );
    const screen = await renderApp(page);
    const band = screen.getByRole("region", { name: "Santé" });

    await expect.element(band.getByText("Répond")).toBeVisible();
    await expect.element(screen.getByText(/Aucun workflow dans/).first()).toBeVisible();
    expect(screen.getByRole("alert").elements()).toEqual([]);
    expect(screen.getByText(/No API of the environment answers/).elements()).toEqual([]);
    expect(screen.getByText(/Les runs ne se lisent pas/).elements()).toEqual([]);
    expect(screen.getByText(/Ses runs ne se lisent pas/).elements()).toEqual([]);
    await expect
      .element(
        screen
          .getByRole("region", { name: "Applications" })
          .getByText("Elle ne lance aucun workflow : elle n'a pas de runs à compter."),
      )
      .toBeVisible();
  });

  it("asks to regenerate only an API that does not describe its workflows: before revision 2", async () => {
    worker.use(
      getListProjectsMockHandler({ projects: [project] }),
      getReadEnvironmentHealthMockHandler({
        ...health,
        applications: [{ ...health.applications[0]!, revision: 1, figures: null }],
      }),
    );
    const screen = await renderApp(page);

    await expect
      .element(
        screen
          .getByRole("region", { name: "Applications" })
          .getByText(
            /Mettez à jour le code de l'outil, dans les réglages du projet, pour avoir la révision 2/,
          ),
      )
      .toBeVisible();
  });

  it("says that the developer hosts Production, and leads to the guide", async () => {
    worker.use(
      getReadEnvironmentHealthMockHandler({
        ...health,
        applications: [],
        environment: { state: "none" },
      }),
    );
    const screen = await renderApp(page.replace("/environments/local", "/environments/production"));

    await expect
      .element(
        screen.getByText("Hébergez-la de votre côté, puis reliez son adresse et sa clé d'admin."),
      )
      .toBeVisible();
    await expect
      .element(screen.getByRole("main").getByRole("link", { name: "Guide" }))
      .toHaveAttribute("href", "/help/environments#staging-and-production");
  });

  it("says in the middle of the page that no API is deployed, and where to connect one", async () => {
    worker.use(
      getReadEnvironmentHealthMockHandler({
        ...health,
        applications: [],
        environment: { state: "none" },
      }),
    );
    const screen = await renderApp(page);

    await expect
      .element(screen.getByRole("heading", { name: /^Aucune application dans / }))
      .toBeVisible();
    await expect
      .element(
        screen.getByRole("main").getByRole("link", { name: "Réglages de l'environnement" }).last(),
      )
      .toHaveAttribute("href", expect.stringMatching(/\/environments\/[^/]+\/settings$/));
    // Nothing of what an API gives: no health band, no runs.
    expect(screen.getByRole("region", { name: "Santé" }).elements()).toEqual([]);
    expect(screen.getByRole("region", { name: "Runs" }).elements()).toEqual([]);
  });
});
