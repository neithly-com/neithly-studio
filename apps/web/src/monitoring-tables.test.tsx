// The tables of the monitoring and of the overview (the applications, the failures per workflow, the
// runs by application, the slowest steps, the grouped errors) are drawn on the common table base
// (#2398): each is a named table, its row names are row headers frozen at the left, and the frame
// holds the scroll, a keyboard stop named after the table, so the page is never wider than the screen.
import "./styles.css";
import { describe, expect, it, onTestFinished } from "vitest";
import { page as browser } from "vitest/browser";

import {
  getListEnvironmentWorkflowsMockHandler,
  getListProjectsMockHandler,
  getReadEnvironmentDurationStatsMockHandler,
  getReadEnvironmentErrorStatsMockHandler,
  getReadEnvironmentHealthMockHandler,
  getReadEnvironmentRunStatsMockHandler,
  getReadEnvironmentStepStatsMockHandler,
} from "#src/api/generated/api.msw";
import type { AdminRunStats, EnvironmentHealth, Project } from "#src/api/generated/api.schemas";
import { showLanguage } from "#src/i18n/i18n";
import { setPreferences } from "#src/lib/preferences";
import { health, LOCAL, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const SHIPPING = "0198f0b2-0000-7000-8000-0000000000e1";

/** Boutique with a second API deployed in Local: the runs by application show. */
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

const up = health.environment as Extract<EnvironmentHealth["environment"], { state: "up" }>;
const counted: EnvironmentHealth = {
  ...health,
  applications: [
    { ...health.applications[0]!, revision: 8 },
    { ...health.applications[0]!, applicationId: SHIPPING, revision: 8 },
  ],
  environment: { ...up, revision: 8 },
};

const FROM = "2026-11-09T13:00:00.000Z";
const BUCKETS = Array.from({ length: 24 }, (_, index) =>
  new Date(Date.parse(FROM) + index * 3_600_000).toISOString(),
);
const hours = (values: Record<number, number> = {}) =>
  BUCKETS.map((_, index) => values[index] ?? 0);
const day: AdminRunStats = {
  from: FROM,
  to: "2026-11-10T12:30:00.000Z",
  bucket: "1h",
  buckets: BUCKETS,
  workflows: [
    {
      slug: "fulfill-order",
      completed: hours({ 14: 100 }),
      failed: hours({ 14: 5 }),
      cancelled: hours(),
      unfinished: hours(),
    },
  ],
};

mockApi(
  getListProjectsMockHandler({ projects: [boutique] }),
  getListEnvironmentWorkflowsMockHandler({ workflows: [] }),
  getReadEnvironmentDurationStatsMockHandler(),
  getReadEnvironmentHealthMockHandler(counted),
  getReadEnvironmentRunStatsMockHandler(day),
  getReadEnvironmentStepStatsMockHandler({
    from: FROM,
    to: day.to,
    steps: [
      {
        workflow: "fulfill-order",
        step: "reserve",
        count: 4,
        runs: 4,
        p50: 900,
        p95: 2400,
        p99: 2400,
        max: 2400,
      },
    ],
  }),
  getReadEnvironmentErrorStatsMockHandler({
    from: FROM,
    to: day.to,
    bucket: "1h",
    buckets: BUCKETS,
    failed: 7,
    groups: 1,
    errors: [
      {
        workflow: "fulfill-order",
        step: "reserve",
        name: "Error",
        message: "Stock insuffisant pour la commande",
        runs: 7,
        first: FROM,
        last: "2026-11-10T12:29:09.000Z",
        series: hours({ 14: 5 }),
      },
    ],
  }),
);

const overview = "/projects/boutique/environments/local";
const wide = () => document.documentElement.scrollWidth > window.innerWidth;

async function screenOf(width: number, language: "en" | "fr") {
  await browser.viewport(width, 900);
  onTestFinished(async () => {
    await browser.viewport(1280, 800);
    await showLanguage("fr");
  });
  return language;
}

describe.each([
  [
    "en",
    {
      applications: "Applications of the environment",
      failures: "Workflows ranked by their failures",
      byApplication: "Figures of each application",
      steps: "Steps ranked by their p95",
      errors: "Groups of failures by error",
      open: "By application",
    },
  ],
  [
    "fr",
    {
      applications: "Applications de l'environnement",
      failures: "Workflows classés par échecs",
      byApplication: "Chiffres de chaque application",
      steps: "Étapes classées par p95",
      errors: "Groupes d'échecs par erreur",
      open: "Par application",
    },
  ],
] as const)("the tables of the monitoring and the overview (%s)", (language, names) => {
  it("are named tables whose row names are frozen row headers, at 1024 px", async () => {
    await screenOf(1024, language);
    setPreferences({ language });
    const screen = await renderApp(`${overview}/monitoring`, { keepPreferences: true });

    // Named once: by the table, or by the stop of its frame when it scrolls.
    for (const [name, row] of [
      [names.applications, "API principale"],
      [names.failures, "fulfill-order"],
    ] as const) {
      await expect.element(screen.getByLabelText(name, { exact: true })).toBeVisible();
      const head = screen.getByRole("rowheader", { name: row });
      await expect.element(head).toBeVisible();
      const style = getComputedStyle(head.element());
      expect(style.position).toBe("sticky");
      expect(style.left).toBe("0px");
    }
    expect(wide()).toBe(false);
  });

  it("scroll inside a frame the keyboard reaches, the page whole, at 390 px", async () => {
    await screenOf(390, language);
    setPreferences({ language });
    const screen = await renderApp(overview, { keepPreferences: true });

    await screen.getByText(names.open).click();
    for (const name of [names.byApplication, names.steps, names.errors]) {
      const frame = screen.getByRole("region", { name, exact: true });
      await expect.element(frame).toBeVisible();
      const element = frame.element();
      expect(element.getAttribute("tabindex")).toBe("0");
      expect(element.scrollWidth).toBeGreaterThan(element.clientWidth);
      expect(getComputedStyle(element).overflowX).toBe("auto");
    }
    expect(wide()).toBe(false);
  });
});
