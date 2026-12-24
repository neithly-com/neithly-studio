// The pages that have nothing to show without a workflow say so in their middle (ADR 0025).
import { describe, expect, it } from "vitest";

import {
  getListEnvironmentRunsMockHandler,
  getListEnvironmentWorkflowsMockHandler,
  getListProjectsMockHandler,
  getReadEnvironmentHealthMockHandler,
  getReadEnvironmentPlanMockHandler,
} from "#src/api/generated/api.msw";
import { health, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getReadEnvironmentHealthMockHandler(health),
  getListEnvironmentWorkflowsMockHandler({ workflows: [] }),
  getListEnvironmentRunsMockHandler({ runs: [], next: null }),
  getReadEnvironmentPlanMockHandler({
    applications: [
      {
        applicationId: project.applications[0]!.id,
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

describe("an environment with no workflow", () => {
  it.each([
    ["flux", "Le flux relie les workflows et leurs événements."],
    ["events", "Les événements sont émis et attendus par les workflows."],
    ["runs", "Les runs viennent des workflows."],
  ])("says so on its %s page, with the way to the editor", async (page, needs) => {
    const screen = await renderApp(`/projects/boutique/environments/local/${page}`);

    await expect
      .element(screen.getByRole("heading", { name: "Aucun workflow dans Local" }))
      .toBeVisible();
    await expect.element(screen.getByText(needs)).toBeVisible();
    await expect.element(screen.getByRole("link", { name: "Ouvrir l'éditeur" })).toBeVisible();
  });
});
