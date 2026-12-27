import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { Project } from "#src/api/generated/api.schemas";
import { engine, project, runs, workflows } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const application = (id: string, slug: string, name: string, type: "api" | "web") => ({
  id,
  slug,
  name,
  type,
  group: null,
  missingSince: null,
  upcoming: false,
});

const lumiere: Project = {
  ...project,
  id: "0198f0b2-0000-7000-8000-00000000aa01",
  slug: "lumiere",
  name: "Groupe Lumière",
  applications: [
    application("0198f0b2-0000-7000-8000-00000000bb01", "facturation", "Facturation", "api"),
    application("0198f0b2-0000-7000-8000-00000000bb02", "portail", "Portail client", "web"),
    {
      ...application("0198f0b2-0000-7000-8000-00000000bb03", "ancien", "Ancien", "api"),
      missingSince: "2026-12-01T09:00:00.000Z",
    },
  ],
};

mockApi(
  getListProjectsMockHandler({ projects: [lumiere] }),
  http.get("*/projects/:projectId/environments/:environmentId/workflows", () =>
    HttpResponse.json(workflows),
  ),
  http.get("*/projects/:projectId/environments/:environmentId/engine", () =>
    HttpResponse.json(engine),
  ),
  http.get("*/projects/:projectId/environments/:environmentId/runs", () => HttpResponse.json(runs)),
);

const ctrlK = () =>
  document.body.dispatchEvent(
    new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }),
  );

describe("the applications in the palette (#2424)", () => {
  it("lists the applications of the projects once something is typed, as « Project › Application » with their kind", async () => {
    const screen = await renderApp("/");
    await expect.element(screen.getByRole("heading", { name: "Projets", level: 1 })).toBeVisible();

    ctrlK();
    await expect.element(screen.getByRole("combobox")).toBeVisible();
    // Empty, the palette is not a list of every application.
    await expect
      .element(screen.getByRole("option", { name: /Groupe Lumière › Facturation/ }))
      .not.toBeInTheDocument();

    await screen.getByRole("combobox").fill("Lumière ›");
    await expect
      .element(screen.getByRole("option", { name: "Groupe Lumière › Facturation Application API" }))
      .toBeVisible();
    await expect
      .element(
        screen.getByRole("option", { name: "Groupe Lumière › Portail client Application Web" }),
      )
      .toBeVisible();
    // One whose folder is gone leaves the palette, as the sidebar.
    await expect.element(screen.getByRole("option", { name: /Ancien/ })).not.toBeInTheDocument();
  });

  it("opens the application page, in the environment the project is last worked in, on Enter", async () => {
    const screen = await renderApp("/");
    await expect.element(screen.getByRole("heading", { name: "Projets", level: 1 })).toBeVisible();

    ctrlK();
    await screen.getByRole("combobox").fill("Lumière › Portail");
    await expect
      .element(screen.getByRole("option", { name: /Portail client/ }))
      .toHaveAttribute("data-highlighted");
    await userEvent.keyboard("{Enter}");

    await expect
      .poll(() => screen.router.state.location.pathname)
      .toBe("/projects/lumiere/environments/local/apps/portail");
  });
});
