// A column read from another extension (`each.extension`): a grid names the profiles only where
// the extension that brings them is installed, and says nothing of them otherwise.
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
const project: Project = { ...fixture };

const screens = (installed: boolean) => ({
  branch: "main",
  screens: [
    {
      extension: "hello",
      screen: {
        ui: 1,
        id: "uses",
        title: "Named",
        at: "ui.project-page@1",
        rank: 76,
        body: [
          {
            type: "table",
            rows: { document: "rights.json", path: "permissions", key: "name", title: "name" },
            rowTitle: "Permission",
            columns: [
              {
                type: "column",
                each: {
                  extension: "profiles",
                  document: "profiles.json",
                  path: "profiles",
                  key: "id",
                  title: "name",
                },
                cells: [
                  {
                    type: "field",
                    document: "rights.json",
                    path: "rules.{row}.{column}",
                    label: "Rule",
                    control: "choice",
                    options: [{ value: "none", label: "No rule", state: "none" }],
                  },
                ],
              },
            ],
          },
        ],
      },
    },
    // The other extension: its screen is what makes it installed here.
    ...(installed
      ? [
          {
            extension: "profiles",
            screen: {
              ui: 1,
              id: "profiles",
              title: "Profiles",
              at: "ui.project-page@1",
              rank: 80,
              body: [],
            },
          },
        ]
      : []),
  ],
  hidden: [],
  problems: [],
  documents: [
    {
      extension: "hello",
      declarations: [{ id: "rights", file: "rights.json", maxBytes: 100000, default: {} }],
    },
    // Installed, and shares nothing: the one case the notice is for.
    ...(installed
      ? [
          {
            extension: "profiles",
            declarations: [
              { id: "profiles", file: "profiles.json", maxBytes: 100000, default: {} },
            ],
          },
        ]
      : []),
  ],
  locales: [],
  stale: false,
});

let installed = false;

const worker = mockApi(
  http.get("*/projects", () => HttpResponse.json({ projects: [project] })),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
  http.get("*/projects/:projectId/extension-screens", () => HttpResponse.json(screens(installed))),
  http.get("*/projects/:projectId/repository/drafts/file", () =>
    HttpResponse.json({ statusCode: 404, problem: "not_found" }, { status: 404 }),
  ),
  http.get("*/projects/:projectId/repository/drafts", () =>
    HttpResponse.json({ branch: "main", head: HEAD, drafts: [] }),
  ),
  http.get("*/projects/:projectId/repository/file", ({ request }) =>
    HttpResponse.json({
      branch: "main",
      path: new URL(request.url).searchParams.get("path"),
      sha: "a".repeat(40),
      commit: HEAD,
      size: 2,
      encoding: "utf-8",
      content: JSON.stringify({ permissions: [{ name: "orders.cancel" }] }),
    }),
  ),
);

describe("a column read from another extension", () => {
  it("says nothing of it where that extension is not installed", async () => {
    installed = false;
    const screen = await renderApp("/projects/boutique/screens/hello/uses?branch=main");
    await expect.element(screen.getByText("orders.cancel")).toBeVisible();
    await expect.element(screen.getByText(/Les colonnes viennent de/)).not.toBeInTheDocument();
  });

  it("says that the columns are not shared where it is installed and shares nothing", async () => {
    installed = true;
    const screen = await renderApp("/projects/boutique/screens/hello/uses?branch=main");
    await expect
      .element(screen.getByText("Les colonnes viennent de profiles, qui ne les partage pas."))
      .toBeVisible();
  });
});
