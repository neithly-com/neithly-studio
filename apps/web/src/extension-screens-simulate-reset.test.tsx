// The answer of a simulation belongs to what was chosen: switching from a user to a group leaves
// no stale result on screen.
import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";

import type { Project, Repository } from "#src/api/generated/api.schemas";
import { linkedRepository, project as fixture } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const HEAD = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";

const repository: Repository = {
  ...linkedRepository,
  workspace: { defaultBranch: "main", branches: [{ name: "main", head: HEAD }] },
};
const project: Project = {
  ...fixture,
  environments: [
    ...fixture.environments,
    {
      ...fixture.environments[0]!,
      id: "0d0d0d0d-0000-4000-8000-000000000001",
      slug: "dev",
      name: "Dev",
      branch: "main",
      deployedByTool: true,
    },
  ],
};

const screens = {
  branch: "main",
  screens: [
    {
      extension: "hello",
      screen: {
        ui: 1,
        id: "choose",
        title: "Counting for",
        at: "ui.project-page@1",
        rank: 75,
        body: [
          {
            type: "simulate",
            title: "Simulate",
            roles: { document: "settings.json", path: "roles", key: "id", title: "name" },
            choose: {
              person: { label: "User", rows: { table: "app_people", label: "name", value: "id" } },
              group: { label: "Group", rows: { table: "app_teams", label: "name", value: "id" } },
            },
          },
        ],
      },
    },
  ],
  hidden: [],
  problems: [],
  documents: [],
  locales: [],
  stale: false,
};

mockApi(
  http.get("*/projects", () => HttpResponse.json({ projects: [project] })),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
  http.get("*/projects/:projectId/extension-screens", () => HttpResponse.json(screens)),
  http.get("*/projects/:projectId/repository/drafts/file", () =>
    HttpResponse.json({ statusCode: 404, problem: "not_found" }, { status: 404 }),
  ),
  http.get("*/projects/:projectId/repository/file", ({ request }) => {
    const content = JSON.stringify({ roles: [{ id: "manager", name: "Manager" }] });
    return HttpResponse.json({
      branch: "main",
      path: new URL(request.url).searchParams.get("path"),
      sha: "a".repeat(40),
      commit: HEAD,
      size: content.length,
      encoding: "utf-8",
      content,
    });
  }),
  http.get("*/projects/:projectId/environments/:environmentId/tables", () =>
    HttpResponse.json({ problem: "unreachable" }, { status: 502 }),
  ),
  http.get("*/projects/:projectId/environments/:environmentId/tables/:table/rows", ({ params }) =>
    HttpResponse.json({
      rows: [{ id: "x1", name: params.table === "app_teams" ? "Team A" : "Alex Martin" }],
      total: 1,
    }),
  ),
  http.post("*/projects/:projectId/extension-screens/simulate", () =>
    HttpResponse.json({
      rules: "running",
      draftChanges: 0,
      tooLong: false,
      rows: [
        {
          table: "orders",
          count: "exact",
          visible: 128,
          total: 412,
          actions: { read: "yes", create: "no", update: "yes", delete: "no" },
        },
      ],
    }),
  ),
);

describe("the result of a simulation", () => {
  it("goes away when the choice switches from a user to a group", async () => {
    const screen = await renderApp("/projects/boutique/screens/hello/choose?branch=main");
    await screen.getByRole("combobox", { name: "User" }).click();
    await screen.getByRole("option", { name: "Alex Martin" }).click();
    await screen.getByRole("button", { name: "Lancer la simulation" }).click();
    await expect.element(screen.getByText("orders")).toBeVisible();
    await screen.getByRole("button", { name: "Groupe" }).click();
    await expect.poll(() => screen.getByText("orders").elements().length).toBe(0);
    window.history.replaceState(null, "", window.location.pathname);
  });

  it("asks for a person or a group, not a role, while nothing is chosen (#2349)", async () => {
    const screen = await renderApp("/projects/boutique/screens/hello/choose?branch=main");
    await expect
      .element(screen.getByText(/Choisissez une personne ou un groupe, puis lancez la simulation/))
      .toBeVisible();
  });
});
