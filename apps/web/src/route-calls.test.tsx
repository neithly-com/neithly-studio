// The calls of the routes that answer in the request (ADR 0074): one count of the failures on every
// screen, the refusals (4xx) apart, and why the last calls went wrong.
import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";

import {
  getListEnvironmentCallProblemsMockHandler,
  getListEnvironmentCallsMockHandler,
  getListEnvironmentRunsMockHandler,
  getListEnvironmentWorkflowsMockHandler,
  getListProjectsMockHandler,
  getReadApplicationLogsMockHandler,
  getReadApplicationMetricsMockHandler,
  getReadEnvironmentEngineMockHandler,
  getReadEnvironmentErrorStatsMockHandler,
  getReadEnvironmentHealthMockHandler,
  getReadEnvironmentPlanMockHandler,
  getReadEnvironmentRunStatsMockHandler,
} from "#src/api/generated/api.msw";
import type {
  AdminCallProblems,
  AdminCalls,
  AdminRunStats,
  EnvironmentHealth,
  EnvironmentPlan,
} from "#src/api/generated/api.schemas";
import { engine, health, MAIN_API, project, runs, workflows } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const TRACE = "4bf92f3577b34da6a3ce929d0e0e4736";
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

const upHealth = health.environment as Extract<EnvironmentHealth["environment"], { state: "up" }>;
const recent = { hours: 24, runs: 3, failed: 0, calls: { total: 48, refused: 23, failed: 2 } };

/** An app of revision 25: 3 runs, none failed, and 48 calls, of which 23 refused and 2 failed. */
const counted: EnvironmentHealth = {
  ...health,
  applications: [
    {
      ...health.applications[0]!,
      revision: 25,
      features: ["workflows", "metrics", "logs", "calls"],
      figures: { active: 1, recent, lastFailedAt: ago(2), overdue: 0 },
    },
  ],
  environment: {
    ...upHealth,
    revision: 25,
    runs: { completed: 2, waiting: 1 },
    recent,
    lastFailedAt: ago(2),
    overdue: { runs: 0, oldest: null, workflows: [] },
  },
};

/** The same app before revision 25: its calls are in its charts only, refusals with the failures. */
const older: EnvironmentHealth = {
  ...counted,
  applications: [
    {
      ...counted.applications[0]!,
      revision: 24,
      features: ["workflows", "metrics", "logs"],
      figures: {
        active: 1,
        recent: { hours: 24, runs: 3, failed: 0 },
        lastFailedAt: null,
        overdue: 0,
      },
    },
  ],
  environment: {
    ...(counted.environment as typeof upHealth),
    revision: 24,
    recent: { hours: 24, runs: 3, failed: 0 },
    lastFailedAt: null,
  },
};

const inRequest = (slug: string, name: string, path: string) => ({
  slug,
  name,
  version: 1,
  description: null,
  inRequest: true,
  versions: [{ version: 1, trigger: { type: "http", method: "POST", path }, emits: [], waits: [] }],
});
const plan: EnvironmentPlan = {
  applications: [
    {
      applicationId: MAIN_API,
      source: "live",
      readAt: ago(0),
      plan: {
        id: "api",
        port: 3000,
        serves: { root: true, modules: [] },
        workflows: [
          inRequest("publish-trip", "Publier un trajet", "/trips"),
          inRequest("log-in", "Se connecter", "/auth/login"),
          inRequest("request-seat", "Demander une place", "/trips/{id}/requests"),
        ],
        events: [],
      },
    },
  ],
};

const calls: AdminCalls = {
  hours: 24,
  since: ago(24),
  workflows: [
    {
      slug: "publish-trip",
      completed: 2,
      refused: 10,
      failed: 0,
      lastProblem: { at: ago(2), status: 409 },
      lastFailedAt: null,
    },
    {
      slug: "log-in",
      completed: 4,
      refused: 0,
      failed: 2,
      lastProblem: { at: ago(2), status: 500 },
      lastFailedAt: ago(2),
    },
    {
      slug: "request-seat",
      completed: 17,
      refused: 13,
      failed: 0,
      lastProblem: { at: ago(2), status: 403 },
      lastFailedAt: null,
    },
  ],
};

const problems: AdminCallProblems = {
  problems: [
    {
      id: "0198f0b2-0000-7000-8000-0000000000a1",
      at: ago(2),
      status: 500,
      message: "BASIC_AUTH_SECRET is missing or shorter than 32 characters",
      traceId: TRACE,
    },
    {
      id: "0198f0b2-0000-7000-8000-0000000000a2",
      at: ago(2),
      status: 401,
      message: "Wrong email or password",
      traceId: null,
    },
  ],
};

const FIRST = Math.floor(Date.now() / 3_600_000) * 3_600_000 - 23 * 3_600_000;
const BUCKETS = Array.from({ length: 24 }, (_, index) =>
  new Date(FIRST + index * 3_600_000).toISOString(),
);
const at21 = (count: number) => BUCKETS.map((_, index) => (index === 21 ? count : 0));
const series = (slug: string, [completed, refused, failed, unfinished]: number[]) => ({
  slug,
  completed: at21(completed!),
  refused: at21(refused!),
  failed: at21(failed!),
  cancelled: at21(0),
  unfinished: at21(unfinished!),
});
const stats: AdminRunStats = {
  from: BUCKETS[0]!,
  to: ago(0),
  bucket: "1h",
  buckets: BUCKETS,
  workflows: [
    series("publish-trip", [2, 10, 0, 0]),
    series("log-in", [4, 0, 2, 0]),
    series("request-seat", [17, 13, 0, 0]),
    series("expire-request", [2, 0, 0, 1]),
  ],
};
/** As an app before revision 25 counts them: what was refused is a failure. */
const olderStats: AdminRunStats = {
  ...stats,
  workflows: stats.workflows.map(({ refused, ...workflow }) => ({
    ...workflow,
    failed: workflow.failed.map((n, index) => n + refused![index]!),
  })),
};

const asked: string[] = [];
const worker = mockApi(
  http.get("*/projects/:projectId/environments/:environmentId/calls*", ({ request }) => {
    asked.push(new URL(request.url).pathname);
  }),
  getListProjectsMockHandler({ projects: [project] }),
  getReadEnvironmentHealthMockHandler(counted),
  getReadEnvironmentEngineMockHandler(engine),
  getReadEnvironmentPlanMockHandler(plan),
  getListEnvironmentWorkflowsMockHandler({ ...workflows, workflows: [] }),
  getListEnvironmentRunsMockHandler({ ...runs, runs: [], next: null }),
  getReadEnvironmentRunStatsMockHandler(stats),
  getListEnvironmentCallsMockHandler(calls),
  getListEnvironmentCallProblemsMockHandler(problems),
);

const place = "/projects/boutique/environments/local";
type Screen = Awaited<ReturnType<typeof renderApp>>;

const cellsOf = (table: { element: () => Element }) =>
  [...table.element().querySelectorAll("tbody tr")].map((row) =>
    [...row.querySelectorAll("th, td")].map((cell) => cell.textContent),
  );

/** The tile of the page called `label`: its value, then its hint. */
const tileOf = (screen: Screen, label: string) => {
  const term = screen.getByRole("term").filter({ hasText: label }).first();
  return {
    term,
    said: () =>
      [...term.element().parentElement!.querySelectorAll("dd")].map((part) => part.textContent),
  };
};

describe("the calls of the routes, counted with the runs", () => {
  it("gives the dashboard one count of the failures, the refusals apart, and what each adds up", async () => {
    const screen = await renderApp(place);

    await expect.element(tileOf(screen, "Refusés en 24 h").term).toBeVisible();
    expect(tileOf(screen, "Échoués en 24 h").said()).toEqual(["2", "0 run · 2 appels"]);
    expect(tileOf(screen, "Refusés en 24 h").said()).toEqual(["23", "appels de routes"]);
    expect(tileOf(screen, "Lancés en 24 h").said()).toEqual(["51", "3 runs · 48 appels"]);
    expect(screen.getByRole("term").filter({ hasText: "En pause" }).elements()).toEqual([]);

    // The band of the health and the chart say the same.
    await expect.element(screen.getByText("2 en 24 h", { exact: true })).toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: "Tous les échecs" }))
      .toHaveAttribute("href", `${place}/runs?tab=calls`);
    await expect
      .element(
        screen.getByRole("img", {
          name: /51, dont 25 terminés, 23 refusés, 2 échoués, 1 en cours/,
        }),
      )
      .toBeVisible();
  });

  it("says where the failed calls are when no error of a run is there to group", async () => {
    worker.use(
      getReadEnvironmentErrorStatsMockHandler({
        ...stats,
        failed: 0,
        groups: 0,
        errors: [],
      }),
    );
    const screen = await renderApp(place);
    const errors = screen.getByRole("region", { name: "Erreurs regroupées" });

    await expect.element(errors.getByText(/ont échoué en 24 h/)).toBeVisible();
    await expect
      .element(errors.getByRole("link", { name: "2 appels de routes" }))
      .toHaveAttribute("href", `${place}/runs?tab=calls`);
  });

  it("keeps the paused runs in sight while there are some", async () => {
    worker.use(
      getReadEnvironmentHealthMockHandler({
        ...counted,
        environment: { ...(counted.environment as typeof upHealth), runs: { paused: 4 } },
      }),
    );
    const screen = await renderApp(place);

    await expect.element(tileOf(screen, "En pause").term).toBeVisible();
    expect(tileOf(screen, "En pause").said()).toEqual(["4"]);
  });

  it("counts the same on the page of the application and in the overview of the project", async () => {
    const screen = await renderApp(`${place}/apps/api`);
    await expect.element(tileOf(screen, "Refusés en 24 h").term).toBeVisible();
    expect(tileOf(screen, "Échoués en 24 h").said()).toEqual([
      "2",
      "0 run · 2 appels · dernier il y a 2 heures",
    ]);
    expect(tileOf(screen, "Lancés en 24 h").said()).toEqual(["51", "3 runs · 48 appels"]);
    await expect
      .element(screen.getByRole("link", { name: /^log-in ?2 échecs/ }))
      .toHaveAttribute("href", `${place}/workflows/log-in?tab=runs`);
    await screen.unmount();

    const overview = await renderApp("/projects/boutique");
    await expect.element(overview.getByText(/2 échecs en 24 h/).first()).toBeVisible();
  });

  it("leaves the refusals out of the failure rate of the Monitoring", async () => {
    const screen = await renderApp(`${place}/monitoring`);
    const table = screen
      .getByRole("region", { name: "Échecs par workflow, 24 h" })
      .getByRole("table");

    await expect.element(table).toBeVisible();
    expect(cellsOf(table)).toEqual([
      ["log-in", "6", "0", "2", expect.stringMatching(/^33,3\s%$/)],
      ["request-seat", "30", "13", "0", expect.stringMatching(/^0\s%$/)],
      ["publish-trip", "12", "10", "0", expect.stringMatching(/^0\s%$/)],
      ["expire-request", "3", "0", "0", expect.stringMatching(/^0\s%$/)],
    ]);
    // No run failed: the page of the workflow says why its calls did.
    await expect
      .element(table.getByRole("link", { name: "2 échecs de log-in en 24 h" }))
      .toHaveAttribute("href", `${place}/workflows/log-in?tab=runs`);
  });

  it("tells the refusals from the failures in the list of the workflows, and finds what fails", async () => {
    const screen = await renderApp(`${place}/workflows`);
    const row = screen.getByRole("row", { name: /Publier un trajet/ });

    await expect.element(row).toMatchTextContent(/12 appels · 10 refusés · 0 échec/);
    await expect
      .element(row.getByRole("link", { name: "10 appels de publish-trip refusés en 24 h" }))
      .toHaveAttribute("href", `${place}/workflows/publish-trip?tab=runs`);
    await screen.unmount();

    const failing = await renderApp(`${place}/workflows?show=failing`);
    await expect.element(failing.getByRole("row", { name: /Se connecter/ })).toBeVisible();
    expect(failing.getByRole("row", { name: /Publier un trajet/ }).elements()).toEqual([]);
  });
});

describe("the calls of the routes, on the page of the runs", () => {
  it("has them beside the runs, by workflow, with their last problem and why they leave no run", async () => {
    const screen = await renderApp(`${place}/runs`);
    const parts = screen.getByRole("group", { name: "Runs ou appels de routes" });
    await expect.element(parts.getByRole("button", { name: "Runs · 3" })).toBeVisible();
    await parts.getByRole("button", { name: "Appels de routes · 48" }).click();

    await expect
      .element(screen.getByText(/^Une route répond tout de suite : elle ne crée pas de run\./))
      .toBeVisible();
    const table = screen.getByRole("table", { name: "Appels de routes par workflow" });
    await expect.element(table.getByRole("link", { name: "Se connecter" })).toBeVisible();
    // Those that failed first, then those refused the most.
    expect(cellsOf(table)).toEqual([
      ["Se connecter", "6", "4", "0", "2", "500 · il y a 2 heures"],
      ["Demander une place", "30", "17", "13", "0", "403 · il y a 2 heures"],
      ["Publier un trajet", "12", "2", "10", "0", "409 · il y a 2 heures"],
    ]);
    expect(screen.router.state.location.search).toEqual({ tab: "calls" });

    await parts.getByRole("button", { name: "Runs · 3" }).click();
    await expect.element(screen.getByText(/^Aucun run pour l'instant/)).toBeVisible();
  });

  it("puts the choice of part in the head of each, beside the title, and names the calls part", async () => {
    const screen = await renderApp(`${place}/runs`);
    const parts = screen.getByRole("group", { name: "Runs ou appels de routes" });
    const inHead = async (title: string) => {
      const heading = screen.getByRole("heading", { name: title, level: 1 });
      await expect.element(parts).toBeVisible();
      const head = heading.element().parentElement!.parentElement!;
      // Inside the line of the title, which nothing precedes.
      expect(head.contains(parts.element())).toBe(true);
      expect(head.parentElement!.firstElementChild).toBe(head);
      expect(
        Math.abs(
          heading.element().getBoundingClientRect().top -
            parts.element().getBoundingClientRect().top,
        ),
      ).toBeLessThan(24);
    };
    await inHead("Runs");
    await parts.getByRole("button", { name: "Appels de routes · 48" }).click();
    await inHead("Appels de routes");
  });

  it("says that no route was called, and that the calls could not be read, apart", async () => {
    worker.use(getListEnvironmentCallsMockHandler({ ...calls, workflows: [] }));
    const screen = await renderApp(`${place}/runs?tab=calls`);
    await expect.element(screen.getByText("Aucune route appelée en 24 h.")).toBeVisible();
    await screen.unmount();

    worker.use(
      http.get("*/projects/:projectId/environments/:environmentId/calls", () =>
        HttpResponse.json({ message: "down" }, { status: 500 }),
      ),
    );
    const failed = await renderApp(`${place}/runs?tab=calls`);
    await expect.element(failed.getByRole("button", { name: "Réessayer" })).toBeVisible();
    expect(failed.getByText("Aucune route appelée en 24 h.").elements()).toEqual([]);
  });

  it("leads from the runs of a workflow that leaves none to its calls", async () => {
    const screen = await renderApp(`${place}/runs?workflow=log-in`);

    await expect
      .element(screen.getByRole("link", { name: "voir ses 6 appels" }))
      .toHaveAttribute("href", `${place}/workflows/log-in?tab=runs`);
  });
});

describe("the calls of a workflow, on its page", () => {
  it("lists the last ones refused or failed with their cause, each with the way to its log", async () => {
    const screen = await renderApp(`${place}/workflows/log-in?tab=runs`);
    const table = screen.getByRole("table", { name: "Derniers appels refusés ou échoués" });

    await expect.element(table).toBeVisible();
    await expect
      .element(screen.getByText("Se connecter · POST /auth/login · 6 appels, 2 échecs en 24 h"))
      .toBeVisible();
    expect(cellsOf(table)).toEqual([
      [
        "Échoué",
        "il y a 2 heures",
        "500",
        "BASIC_AUTH_SECRET is missing or shorter than 32 characters",
        "Voir les logs",
      ],
      // No trace, no telemetry: nothing to lead to.
      ["Refusé", "il y a 2 heures", "401", "Wrong email or password", "—"],
    ]);
    await expect
      .element(table.getByRole("link", { name: "Voir les logs" }))
      .toHaveAttribute("href", `${place}/apps/api?tab=monitoring&trace=${TRACE}`);
  });

  it("opens the log of the API on the lines of the request of the link", async () => {
    const read: URLSearchParams[] = [];
    worker.use(
      http.get(
        "*/projects/:projectId/environments/:environmentId/applications/:applicationId/logs",
        ({ request }) => {
          read.push(new URL(request.url).searchParams);
        },
      ),
      getReadApplicationLogsMockHandler({
        instance: { id: "a" },
        first: 1,
        last: 1,
        limits: { lines: 2000, bytes: 1_048_576, line: 8192 },
        lines: [
          {
            seq: 1,
            time: ago(2),
            level: "error",
            message: "log-in failed",
            traceId: TRACE,
            runId: null,
            text: "{}",
            truncated: false,
          },
        ],
      }),
      getReadApplicationMetricsMockHandler({
        instance: { id: "a" },
        now: ago(0),
        startedAt: ago(5),
        window: "1h",
        bucket: "1m",
        buckets: [ago(1)],
        from: ago(1),
        durationBounds: [],
        process: {
          rss: [1],
          heapUsed: [1],
          cpu: [0],
          eventLoopP50: [1],
          eventLoopP99: [1],
          current: { rss: 1, heapUsed: 1, cpu: 0, eventLoopP50: 1, eventLoopP99: 1 },
        },
        routes: [],
        unmatched: [0],
      }),
    );
    const screen = await renderApp(`${place}/apps/api?tab=monitoring&trace=${TRACE}`);

    await expect.element(screen.getByText("log-in failed")).toBeVisible();
    expect(read.map((search) => search.get("traceId"))).toEqual([TRACE]);
    // Under the measures, it comes into sight by itself.
    await expect.element(screen.getByText("log-in failed")).toBeInViewport();
    // Its filter goes as any other.
    await screen.getByRole("button", { name: /^Retirer le filtre Requête/ }).click();
    await expect.poll(() => read.at(-1)!.get("traceId")).toBeNull();
  });
});

describe("an application that does not count its calls apart yet (before revision 25)", () => {
  const before = () => {
    asked.length = 0;
    worker.use(
      getReadEnvironmentHealthMockHandler(older),
      getReadEnvironmentRunStatsMockHandler(olderStats),
    );
  };

  it("keeps the dashboard it had, and is never asked for them", async () => {
    before();
    const screen = await renderApp(place);

    await expect.element(tileOf(screen, "En pause").term).toBeVisible();
    expect(tileOf(screen, "Échoués en 24 h").said()).toEqual(["0"]);
    expect(tileOf(screen, "Lancés en 24 h").said()).toEqual(["3"]);
    await expect
      .element(screen.getByRole("img", { name: /25 terminés, 25 échoués/ }))
      .toBeVisible();
    expect(screen.getByText(/Refusés/).elements()).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("has no part of the calls on the page of the runs, even from a link to it", async () => {
    before();
    const screen = await renderApp(`${place}/runs?tab=calls`);

    await expect.element(screen.getByText(/^Aucun run pour l'instant/)).toBeVisible();
    expect(screen.getByText(/Appels de routes/).elements()).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("has no tab of the calls on the page of a workflow, even from a link to it", async () => {
    before();
    const screen = await renderApp(`${place}/workflows/log-in?tab=runs`);

    await expect
      .element(screen.getByRole("tab", { name: "Aperçu" }))
      .toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Runs" }).elements()).toEqual([]);
    expect(asked).toEqual([]);
  });
});
