import "../styles.css";
import { describe, expect, it } from "vitest";

import {
  getListEnvironmentRunsMockHandler,
  getListEnvironmentWorkflowsMockHandler,
  getListJobsMockHandler,
  getListProjectsMockHandler,
  getReadDevMockHandler,
  getReadEnvironmentEngineMockHandler,
  getReadEnvironmentHealthMockHandler,
  getReadEnvironmentPlanMockHandler,
} from "#src/api/generated/api.msw";
import type { DevState, Project } from "#src/api/generated/api.schemas";
import { engine, health, MAIN_API, project, runs, workflows } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const DEV = "0198f0b2-0000-7000-8000-0000000000d1";

/** Boutique with a Dev that the tool deploys, beside Local and Production. */
const boutique: Project = {
  ...project,
  environments: [
    {
      id: DEV,
      slug: "dev",
      name: "Dev",
      icon: null,
      color: null,
      branch: "dev",
      protected: false,
      deployedByTool: true,
      readByBrowser: false,
      createdAt: "2026-11-15T10:00:00.000Z",
      deployments: [
        { applicationId: MAIN_API, url: "http://127.0.0.1:4100", connected: true, keySetAt: null },
      ],
    },
    ...project.environments,
  ],
};

const job = (status: "passed" | "failed"): NonNullable<DevState["job"]> => ({
  id: "0198f0b2-0000-7000-8000-0000000000d2",
  kind: "dev",
  branch: "dev",
  commit: "b".repeat(40),
  status,
  createdAt: "2026-11-15T10:00:00.000Z",
  startedAt: "2026-11-15T10:00:00.000Z",
  endedAt: "2026-11-15T10:01:00.000Z",
  steps: [],
});

const dev = (status: "passed" | "failed"): DevState => ({
  branch: "dev",
  head: "b".repeat(40),
  commit: "a".repeat(40),
  deployedAt: "2026-11-15T09:00:00.000Z",
  job: job(status),
  applications: [],
});

const worker = mockApi(
  getListProjectsMockHandler({ projects: [boutique] }),
  getReadEnvironmentHealthMockHandler(health),
  getReadEnvironmentEngineMockHandler(engine),
  getReadEnvironmentPlanMockHandler(),
  getListEnvironmentWorkflowsMockHandler(workflows),
  getListEnvironmentRunsMockHandler(runs),
  getListJobsMockHandler({ jobs: [] }),
  getReadDevMockHandler(dev("passed")),
);

describe("the overview of a project and the deploy of Dev", () => {
  // The old process keeps answering after a failed deploy: its health alone said « Responding »
  // (test of 2026-12-23, H15).
  it("does not say that Dev responds when its last deploy failed", async () => {
    worker.use(getReadDevMockHandler(dev("failed")));
    const screen = await renderApp("/projects/boutique");
    await expect.element(screen.getByText("Déploiement en échec").first()).toBeVisible();
    await expect
      .element(screen.getByText("le déploiement de bbbbbbb a échoué", { exact: false }).first())
      .toBeVisible();
    await expect
      .element(screen.getByText("Fait tourner aaaaaaa", { exact: false }).first())
      .toBeVisible();
  });

  it("keeps saying that Dev responds when its last deploy passed", async () => {
    const screen = await renderApp("/projects/boutique");
    await expect.element(screen.getByText("Répond").first()).toBeVisible();
    expect(screen.getByText("Déploiement en échec").elements()).toHaveLength(0);
  });
});
