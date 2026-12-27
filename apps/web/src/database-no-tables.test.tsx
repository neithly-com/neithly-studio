import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";

import {
  getListProjectsMockHandler,
  getReadEnvironmentEngineMockHandler,
  getReadEnvironmentHealthMockHandler,
} from "#src/api/generated/api.msw";
import { engine, health, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getReadEnvironmentEngineMockHandler(engine),
);

/** The health of the environment, its API serving `revision` of the admin API. */
function healthAt(revision: number) {
  return {
    ...health,
    applications: health.applications.map((application) => ({ ...application, revision })),
    environment: { ...health.environment, revision },
  } as typeof health;
}

describe("the database of a project whose API serves no tables", () => {
  it("says a project of revision 6 or more has no database yet, not to update the tool", async () => {
    worker.use(
      getReadEnvironmentHealthMockHandler(healthAt(31)),
      http.get("*/projects/:projectId/environments/:environmentId/tables", () =>
        HttpResponse.json(
          { problem: "outdated", message: "The project serves revision 31, without tables" },
          { status: 424 },
        ),
      ),
    );
    const screen = await renderApp("/projects/boutique/environments/local/database");

    await expect
      .element(
        screen.getByText(
          "Le projet ne donne pas ses tables : il sert la révision 31 de l'API d'administration, mais n'a pas encore de base de données. Elle arrive avec la première table.",
        ),
      )
      .toBeVisible();
  });
});
