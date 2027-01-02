// The empty state of a table of an extension screen: the headers stay and one sentence says there
// are no rows (the generic key `screens:table.empty`), only once the rows were read.
import "./styles.css";
import { HttpResponse, delay, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import type { Project, Repository } from "#src/api/generated/api.schemas";
import { linkedRepository, project as fixture, signedIn } from "#src/test-fixtures";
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
        id: "empty",
        title: "Named",
        at: "ui.project-page@1",
        rank: 76,
        body: [
          {
            type: "table",
            rows: {
              document: "rights.json",
              path: "permissions",
              key: "id",
              title: "name",
              fields: [
                {
                  type: "field",
                  document: "rights.json",
                  path: "description",
                  label: "What it allows",
                  control: "text",
                },
              ],
              add: { label: "Add a permission", default: { id: { $generate: "id" }, name: "" } },
              removable: true,
              editable: true,
            },
            rowTitle: "Permission",
            columns: [
              {
                type: "column",
                key: "manager",
                title: "Manager",
                cells: [
                  {
                    type: "field",
                    document: "rights.json",
                    path: "roles.{column}.{row}",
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

let document = "{}";
let mode: "ok" | "fail" | "slow" = "ok";

const worker = mockApi(
  http.get("*/projects", () => HttpResponse.json({ projects: [project] })),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
  http.get("*/projects/:projectId/extension-screens", () => HttpResponse.json(screens)),
  http.get("*/projects/:projectId/repository/drafts/file", () =>
    HttpResponse.json({ statusCode: 404, problem: "not_found" }, { status: 404 }),
  ),
  http.get("*/projects/:projectId/repository/drafts", () =>
    HttpResponse.json({ branch: "main", head: HEAD, drafts: [] }),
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
  http.get("*/projects/:projectId/repository/file", async ({ request }) => {
    if (mode === "fail") return HttpResponse.json({ statusCode: 500 }, { status: 500 });
    if (mode === "slow") await delay(600);
    return HttpResponse.json({
      branch: "main",
      path: new URL(request.url).searchParams.get("path"),
      sha: "a".repeat(40),
      commit: HEAD,
      size: document.length,
      encoding: "utf-8",
      content: document,
    });
  }),
);

beforeEach(() => {
  mode = "ok";
  document = JSON.stringify({ permissions: [] });
});

const PATH = "/projects/boutique/screens/hello/empty?branch=main";
// The tests read the pages in French; `language: "default"` opens them as a new viewer, in English.
const open = () => renderApp(PATH);
const openEnglish = () => renderApp(PATH, { language: "default" });

describe("the empty state of a table of an extension", () => {
  it("keeps the headers and says one sentence in the frame", async () => {
    const screen = await open();
    await expect.element(screen.getByText("Aucune ligne pour l'instant.")).toBeVisible();
    await expect.element(screen.getByRole("columnheader", { name: "Permission" })).toBeVisible();
    await expect
      .element(screen.getByRole("columnheader", { name: "What it allows" }))
      .toBeVisible();
    // In the frame, under the headers: the same table.
    expect(
      screen.getByText("Aucune ligne pour l'instant.").element().closest("table"),
    ).not.toBeNull();
  });

  it("says it in English", async () => {
    const screen = await openEnglish();
    await expect.element(screen.getByText("No rows yet.")).toBeVisible();
  });

  it("says the same sentence to a reader, who has no button to add", async () => {
    worker.use(
      http.get("*/session", () =>
        HttpResponse.json({ ...signedIn, account: { ...signedIn.account, role: "reader" } }),
      ),
    );
    const screen = await open();
    await expect.element(screen.getByText("Aucune ligne pour l'instant.")).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Add a permission" }))
      .not.toBeInTheDocument();
  });

  it("gives the place to a new row being typed", async () => {
    const screen = await open();
    await expect.element(screen.getByText("Aucune ligne pour l'instant.")).toBeVisible();
    await screen.getByRole("button", { name: "Add a permission" }).click();
    await expect.element(screen.getByRole("textbox", { name: "Permission" })).toBeVisible();
    await expect.element(screen.getByText("Aucune ligne pour l'instant.")).not.toBeInTheDocument();
  });

  it("keeps the add button for a writer", async () => {
    const screen = await open();
    await expect.element(screen.getByRole("button", { name: "Add a permission" })).toBeVisible();
  });

  it("says nothing when the table has rows", async () => {
    document = JSON.stringify({ permissions: [{ id: "p1", name: "orders.cancel" }] });
    const screen = await open();
    await expect.element(screen.getByText("orders.cancel")).toBeVisible();
    await expect.element(screen.getByText("Aucune ligne pour l'instant.")).not.toBeInTheDocument();
  });

  it("says nothing while the rows load", async () => {
    mode = "slow";
    const screen = await open();
    await expect.element(screen.getByRole("columnheader", { name: "Permission" })).toBeVisible();
    await expect.element(screen.getByText("Aucune ligne pour l'instant.")).not.toBeInTheDocument();
    await expect.element(screen.getByText("Aucune ligne pour l'instant.")).toBeVisible();
  });

  it("says nothing when the rows could not be read", async () => {
    mode = "fail";
    const screen = await open();
    await expect.element(screen.getByRole("columnheader", { name: "Permission" })).toBeVisible();
    // Every retry over, and the failure drawn.
    const failed = () =>
      screen.queryClient
        .getQueryCache()
        .getAll()
        .some(
          (query) => query.queryKey[0] === "extension-document" && query.state.status === "error",
        );
    await expect.poll(() => failed() && screen.queryClient.isFetching() === 0).toBe(true);
    await new Promise(requestAnimationFrame);
    await expect.element(screen.getByText("Aucune ligne pour l'instant.")).not.toBeInTheDocument();
  });

  it("keeps the sentence in view when the frame scrolls sideways", async () => {
    const screen = await open();
    const sentence = screen.getByText("Aucune ligne pour l'instant.");
    await expect.element(sentence).toBeVisible();
    const frame = sentence.element().closest("table")?.parentElement;
    expect(frame).toBeDefined();
    if (!frame) return;
    // Force the overflow of a phone: the sentence must follow the left edge of the frame.
    const table = frame.querySelector("table");
    if (table) table.style.minWidth = "1600px";
    frame.scrollLeft = 300;
    await new Promise((done) => requestAnimationFrame(done));
    const sentenceBox = sentence.element().getBoundingClientRect();
    const frameBox = frame.getBoundingClientRect();
    expect(frame.scrollLeft).toBeGreaterThan(0);
    expect(sentenceBox.left).toBeGreaterThanOrEqual(frameBox.left - 1);
    expect(sentenceBox.right).toBeLessThanOrEqual(frameBox.right + 1);
  });
});
