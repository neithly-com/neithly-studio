// The tool whose database is down, seen from the console (scenario 17, R3).
import "./styles.css";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));

describe("the session while the database is down", () => {
  it("says so at once, with a retry, instead of a blank page", async () => {
    worker.use(
      http.get("*/session", () =>
        HttpResponse.json(
          {
            statusCode: 503,
            problem: "database_unavailable",
            message: "The database is unavailable.",
          },
          { status: 503 },
        ),
      ),
    );
    const screen = await renderApp("/");

    // Under the 1 s of the first silent retry a network error would get.
    await expect
      .element(screen.getByRole("button", { name: "Réessayer" }), { timeout: 900 })
      .toBeVisible();
    await expect
      .element(screen.getByText(/La base de données de l'outil ne répond pas/))
      .toBeVisible();
  });
});
