// The « Used by » column of a table of an extension screen (#1909): where the code of the project
// asks for each permission the rows name, read from the element index of the branch.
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

const screens = {
  branch: "main",
  screens: [
    {
      // Where the code asks for what each row names, a last column of the grid (#1909).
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
            usedBy: { title: "Used by", tool: "permissions" },
            columns: [
              {
                type: "column",
                key: "manager",
                title: "Manager",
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
  http.get("*/projects/:projectId/repository/file", ({ request }) =>
    HttpResponse.json({
      branch: "main",
      path: new URL(request.url).searchParams.get("path"),
      sha: "a".repeat(40),
      commit: HEAD,
      size: document.length,
      encoding: "utf-8",
      content: document,
    }),
  ),
);

describe("the « Used by » column of an extension screen", () => {
  it("says where the code asks for each permission: an icon per kind of place, and the files over it", async () => {
    document = JSON.stringify({
      permissions: [{ name: "orders.cancel" }, { name: "invoices.export" }],
    });
    const route = (file: string) => ({
      name: "orders.cancel",
      kind: "route",
      path: `apps/api/src/orders/${file}.controller.ts`,
      line: 8,
    });
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        HttpResponse.json({
          branch: "main",
          head: HEAD,
          oldVersionColumns: [],
          permissionUses: [
            ...["a", "b", "c", "d", "e"].map(route),
            {
              name: "orders.cancel",
              kind: "event",
              path: "apps/api/src/orders/cancelled.workflow.ts",
              line: 12,
            },
          ],
          truncated: false,
          problems: [],
          elements: [],
        }),
      ),
    );
    const screen = await renderApp("/projects/boutique/screens/hello/uses?branch=main");
    await expect.element(screen.getByText("Used by", { exact: true })).toBeVisible();
    // One icon per kind, each saying its kind and how many files; none for a permission nobody asks for.
    const routes = screen.getByRole("img", { name: "Route · 5 fichiers" });
    await expect.element(routes).toBeVisible();
    await expect.element(screen.getByRole("img", { name: "Événement · 1 fichier" })).toBeVisible();
    await expect
      .element(screen.getByRole("img", { name: "Workflow · 1 fichier" }))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("img", { name: "Aucun usage trouvé par l'outil" }))
      .toBeVisible();
    // Over the icon, the first files only, then how many more.
    await routes.hover();
    await expect.element(screen.getByText("orders/a.controller.ts")).toBeVisible();
    await expect.element(screen.getByText("orders/c.controller.ts")).toBeVisible();
    await expect.element(screen.getByText("et 2 autres")).toBeVisible();
    await expect.element(screen.getByText("orders/d.controller.ts")).not.toBeInTheDocument();
  });

  it("shows a use asked in a controller drafted and not committed yet", async () => {
    document = JSON.stringify({ permissions: [{ name: "orders.cancel" }] });
    const path = "apps/api/src/orders/orders.controller.ts";
    const text = `
      import { Controller, Post } from "@nestjs/common";
      import { Requires } from "@neithly/permissions";

      @Controller("orders")
      export class OrdersController {
        @Post(":id/cancel")
        @Requires("orders.cancel", { idParam: "id" })
        cancel() {}
      }
    `;
    worker.use(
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
      http.get("*/projects/:projectId/repository/drafts", () =>
        HttpResponse.json({
          branch: "main",
          head: HEAD,
          drafts: [
            {
              path,
              kind: "added",
              encoding: "utf-8",
              base: HEAD,
              baseSha: null,
              updatedAt: "2026-12-14T10:00:00.000Z",
              savedBy: null,
              stale: false,
              conflicted: false,
            },
          ],
        }),
      ),
      // Only the controller has a draft: the document of the screen is read from the branch.
      http.get("*/projects/:projectId/repository/drafts/file", ({ request }) =>
        new URL(request.url).searchParams.get("path") === path
          ? HttpResponse.json({
              branch: "main",
              path,
              kind: "added",
              encoding: "utf-8",
              content: text,
              base: HEAD,
              baseSha: null,
              updatedAt: "2026-12-14T10:00:00.000Z",
            })
          : HttpResponse.json({ statusCode: 404, problem: "not_found" }, { status: 404 }),
      ),
    );
    const screen = await renderApp("/projects/boutique/screens/hello/uses?branch=main");
    await expect.element(screen.getByRole("img", { name: "Route · 1 fichier" })).toBeVisible();
    await expect
      .element(screen.getByRole("img", { name: "Aucun usage trouvé par l'outil" }))
      .not.toBeInTheDocument();
  });
});
