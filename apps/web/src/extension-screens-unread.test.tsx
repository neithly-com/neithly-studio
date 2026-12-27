// The screens of an extension whose document could not be read (#2405): nothing is added to what
// was not read, or the first save would replace the whole document with that one row.
import "./styles.css";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import type { Project, Repository } from "#src/api/generated/api.schemas";
import { linkedRepository, project as fixture } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const HEAD = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";

const repository: Repository = {
  ...linkedRepository,
  workspace: { defaultBranch: "main", branches: [{ name: "main", head: HEAD }] },
};
const project: Project = { ...fixture };

const screens = {
  branch: "main",
  screens: [
    {
      extension: "hello",
      screen: {
        ui: 1,
        id: "roles",
        title: "Roles",
        at: "ui.project-page@1",
        rank: 80,
        body: [
          {
            type: "tree",
            document: "rights.json",
            path: "tree",
            id: "id",
            parent: "parent",
            card: { title: "name" },
            add: { label: "Add a role", default: { name: "New role" } },
            actions: ["add"],
            movable: false,
          },
        ],
      },
    },
    {
      extension: "hello",
      screen: {
        ui: 1,
        id: "profiles",
        title: "Profiles",
        at: "ui.project-page@1",
        rank: 81,
        body: [
          {
            type: "list",
            document: "rights.json",
            path: "profiles",
            item: [
              {
                type: "field",
                document: "rights.json",
                path: "name",
                label: "Name",
                control: "text",
              },
            ],
            add: { label: "Add a profile", default: { name: "New" } },
            removable: true,
            maxItems: 50,
          },
        ],
      },
    },
  ],
  hidden: [],
  problems: [],
  documents: [
    {
      extension: "hello",
      declarations: [{ id: "rights", file: "rights.json", maxBytes: 100000, default: {} }],
    },
  ],
  locales: [],
  stale: false,
};

let readable = false;
const written: unknown[] = [];

mockApi(
  http.get("*/projects", () => HttpResponse.json({ projects: [project] })),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
  http.get("*/projects/:projectId/extension-screens", () => HttpResponse.json(screens)),
  http.get("*/projects/:projectId/repository/drafts/file", () =>
    HttpResponse.json({ statusCode: 404, problem: "not_found" }, { status: 404 }),
  ),
  http.get("*/projects/:projectId/repository/drafts", () =>
    HttpResponse.json({ branch: "main", head: HEAD, drafts: [] }),
  ),
  http.put("*/projects/:projectId/repository/drafts/file", async ({ request }) => {
    written.push(await request.json());
    return HttpResponse.json({ statusCode: 500, problem: "unreachable" }, { status: 500 });
  }),
  http.get("*/projects/:projectId/repository/file", ({ request }) => {
    if (!readable) {
      return HttpResponse.json({ statusCode: 502, problem: "unreachable" }, { status: 502 });
    }
    const content = JSON.stringify({ tree: [], profiles: [] });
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
);

describe("an add button of an extension screen", () => {
  beforeEach(() => {
    written.length = 0;
  });

  for (const [screen, button] of [
    ["roles", "Add a role"],
    ["profiles", "Add a profile"],
  ] as const) {
    it(`is off when the document of the ${screen} could not be read`, async () => {
      readable = false;
      const page = await renderApp(`/projects/boutique/screens/hello/${screen}?branch=main`);
      await expect.element(page.getByText("Cette valeur n'a pas pu être lue.")).toBeVisible();
      await expect.element(page.getByRole("button", { name: button })).toBeDisabled();
      expect(written).toEqual([]);
    });

    it(`is on when the document of the ${screen} is read`, async () => {
      readable = true;
      const page = await renderApp(`/projects/boutique/screens/hello/${screen}?branch=main`);
      await expect.element(page.getByRole("button", { name: button })).toBeEnabled();
    });
  }
});
