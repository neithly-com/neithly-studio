// The workflow of an extension on the home of the editor (#2195), with those of the project.
import "./styles.css";
import { HttpResponse, http } from "msw";
import { expect, it } from "vitest";

import {
  getListProjectsMockHandler,
  getReadElementIndexMockHandler,
} from "#src/api/generated/api.msw";
import { linkedRepository, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const HEAD = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";
const PATH = "packages/acme--stripe/src/thank-customer.workflow.ts";

mockApi(
  http.get("*/projects/:projectId/repository/files", () =>
    HttpResponse.json({ branch: "main", paths: [], truncated: false }),
  ),
  getListProjectsMockHandler({ projects: [project] }),
  getReadElementIndexMockHandler({
    branch: "main",
    head: HEAD,
    elements: [
      {
        kind: "extension-workflow",
        path: PATH,
        at: { from: 0, to: 9, line: 1, endLine: 3 },
        extension: "acme--stripe",
        slug: "acme--stripe--thank-customer",
        label: { en: "Thank the customer", fr: "Remercier le client" },
      },
    ],
    problems: [],
    oldVersionColumns: [],
    permissionUses: [],
    truncated: false,
  }),
  http.get("*/projects/:projectId/repository", () =>
    HttpResponse.json({
      ...linkedRepository,
      workspace: { defaultBranch: "main", branches: [{ name: "main", head: HEAD }] },
    }),
  ),
  http.get("*/projects/:projectId/repository/drafts", () =>
    HttpResponse.json({ branch: "main", head: HEAD, drafts: [] }),
  ),
  http.get("*/projects/:projectId/repository/tree", () =>
    HttpResponse.json({ branch: "main", path: "", entries: [] }),
  ),
);

it("is among the workflows, by the text its extension gives it, and opens its file", async () => {
  const screen = await renderApp("/projects/boutique/editor");
  const elements = screen.getByRole("region", { name: "Éléments" });

  await expect.element(elements.getByRole("heading", { name: "Workflows · 1" })).toBeVisible();
  await expect.element(elements.getByText("Remercier le client")).toBeVisible();
  await expect
    .element(elements.getByRole("link", { name: "acme--stripe--thank-customer" }))
    .toHaveAttribute("title", `Workflow · ${PATH}`);
  await elements.getByRole("link", { name: "acme--stripe--thank-customer" }).click();
  await expect
    .poll(() => screen.router.state.location.search)
    .toEqual({ branch: "main", path: PATH });
});

it("is found in the palette by its text, and said to be a workflow", async () => {
  const screen = await renderApp("/projects/boutique/editor");
  await expect.element(screen.getByRole("region", { name: "Éléments" })).toBeVisible();
  await screen.getByRole("button", { name: /Aller à/ }).click();
  const palette = screen.getByRole("dialog", { name: "Palette de commandes" });
  await palette.getByRole("combobox").fill("Remercier");

  await expect
    .element(palette.getByRole("option", { name: /Remercier le client\s*Workflow/ }))
    .toBeVisible();
});
