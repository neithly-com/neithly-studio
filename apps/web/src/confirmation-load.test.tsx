import "./styles.css";
import { HttpResponse, http } from "msw";
import { expect, it, vi } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

// The code of the dialog does not come: the network went between the page and the click.
vi.mock("#src/components/confirmations/confirmation-dialog", () => {
  throw new TypeError("Failed to fetch dynamically imported module");
});

mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  http.get("*/confirmations", () =>
    HttpResponse.json({
      confirmations: [
        {
          id: "33333333-3333-4333-8333-333333333333",
          projectId: project.id,
          keyName: "Claude Code",
          action: { kind: "deploy", branch: "dev", commit: null },
          warnings: [{ kind: "migration_unwritten" }],
          askedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          state: "waiting",
        },
      ],
    }),
  ),
);

it("says that the request of an assistant could not be opened, and leaves the page and its button", async () => {
  const screen = await renderApp("/");
  const see = screen.getByRole("button", { name: "Voir la demande" });
  await see.click();
  await expect.element(screen.getByText("La demande n'a pas pu s'ouvrir.")).toBeVisible();
  await expect.element(see).toBeEnabled();
  await expect.element(screen.getByRole("heading", { name: "Projets", level: 1 })).toBeVisible();
});
