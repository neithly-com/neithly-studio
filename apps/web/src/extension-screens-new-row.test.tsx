// What an add button writes (#2513): a text key in the default row becomes the sentence of the
// extension in the language of the console, never the key itself.
import "./styles.css";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Project, Repository } from "#src/api/generated/api.schemas";
import { linkedRepository, project as fixture } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const HEAD = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";

const repository: Repository = {
  ...linkedRepository,
  workspace: { defaultBranch: "main", branches: [{ name: "main", head: HEAD }] },
};
const project: Project = { ...fixture };

const screen = (id: string, body: object) => ({
  extension: "hello",
  screen: { ui: 1, id, title: id, at: "ui.project-page@1", rank: 50, body: [body] },
});

const screens = {
  branch: "main",
  screens: [
    screen("tree", {
      type: "tree",
      document: "rights.json",
      path: "roles",
      card: { title: "name" },
      actions: ["add"],
      maxItems: 50,
      add: {
        label: "Add a role",
        default: { name: { key: "roles.new" }, id: { $generate: "id", prefix: "r_" } },
      },
    }),
    screen("profiles", {
      type: "list",
      document: "rights.json",
      path: "roles",
      item: [
        { type: "field", document: "rights.json", path: "name", label: "Name", control: "text" },
      ],
      // A `key` of the row itself is data, not a text.
      add: { label: "Add a row", default: { key: "roles.new" } },
      maxItems: 50,
    }),
    screen("table", {
      type: "table",
      rows: {
        document: "rights.json",
        path: "roles",
        key: "id",
        title: "name",
        add: {
          label: "Add in the table",
          default: { id: { $generate: "id" }, name: { key: "roles.new" } },
        },
        editable: true,
      },
      rowTitle: "Role",
      columns: [
        {
          type: "column",
          key: "manager",
          title: "Manager",
          cells: [
            {
              type: "field",
              document: "rights.json",
              path: "rules.{column}.{row}",
              label: "Rule",
              control: "choice",
              options: [{ value: "none", label: "No rule", state: "none" }],
            },
          ],
        },
      ],
    }),
  ],
  hidden: [],
  problems: [],
  documents: [
    {
      extension: "hello",
      declarations: [{ id: "rights", file: "rights.json", maxBytes: 100000, default: {} }],
    },
  ],
  locales: [
    {
      extension: "hello",
      messages: { en: { "roles.new": "New role" }, fr: { "roles.new": "Nouveau rôle" } },
    },
  ],
  stale: false,
};

let written: { roles: Record<string, string>[] }[] = [];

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
  http.get("*/projects/:projectId/repository/file", () =>
    HttpResponse.json({
      branch: "main",
      path: "rights.json",
      sha: "a".repeat(40),
      commit: HEAD,
      size: 12,
      encoding: "utf-8",
      content: '{"roles":[]}',
    }),
  ),
  http.get("*/projects/:projectId/repository/index", () =>
    HttpResponse.json({
      branch: "main",
      head: HEAD,
      oldVersionColumns: [],
      permissionUses: [],
      truncated: false,
      problems: [],
      elements: [],
    }),
  ),
  http.put("*/projects/:projectId/extension-screens/documents", async ({ request }) => {
    const body = (await request.json()) as { value: (typeof written)[number] };
    written.push(body.value);
    return HttpResponse.json({ path: "x", updatedAt: "2026-12-28T07:00:00.000Z" });
  }),
);

beforeEach(() => {
  written = [];
});

const open = (id: string) => renderApp(`/projects/boutique/screens/hello/${id}?branch=main`);

describe("the row an add button makes (#2513)", () => {
  it("names a new card of a tree with the text of the key, in the console's language", async () => {
    const page = await open("tree");
    await page.getByRole("button", { name: "Add a role" }).click();
    await vi.waitFor(() => expect(written).toHaveLength(1));
    expect(written[0]?.roles[0]).toEqual({
      id: expect.stringMatching(/^r_[0-9a-f]{8}$/),
      name: "Nouveau rôle",
    });
  });

  it("keeps a `key` of the row itself, which is data, in a list", async () => {
    const page = await open("profiles");
    await page.getByRole("button", { name: "Add a row" }).click();
    await vi.waitFor(() => expect(written).toHaveLength(1));
    expect(written[0]?.roles).toEqual([{ key: "roles.new" }]);
  });

  it("opens the new row of a table with the text of the key", async () => {
    const page = await open("table");
    await page.getByRole("button", { name: "Add in the table" }).click();
    await expect.element(page.getByRole("textbox", { name: "Role" })).toHaveValue("Nouveau rôle");
  });
});
