// The « Used by » column of a table of an extension screen (#1909): where the code of the project
// asks for each permission the rows name, read from the element index of the branch.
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

const field = (path: string, label: string, extra: object = {}) => ({
  type: "field",
  document: "rights.json",
  path,
  label,
  control: "text",
  ...extra,
});

const screens = {
  branch: "main",
  screens: [
    {
      extension: "hello",
      screen: {
        ui: 1,
        id: "rows",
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
                field("table", "Table", {
                  control: "select",
                  options: [
                    { value: "orders", label: "orders" },
                    { value: "deliveries", label: "deliveries" },
                  ],
                }),
                field("description", "What it allows"),
              ],
              add: { label: "Add a permission", default: { id: { $generate: "id" }, name: "" } },
              removable: true,
              editable: true,
            },
            usedBy: { title: "Used by", tool: "permissions" },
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
let written: { permissions: Record<string, string>[] }[] = [];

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
    const body = (await request.json()) as { value: { permissions: Record<string, string>[] } };
    written.push(body.value);
    document = JSON.stringify(body.value);
    return HttpResponse.json({ path: "x", updatedAt: "2026-12-27T07:00:00.000Z" });
  }),
);

beforeEach(() => {
  written = [];
  document = JSON.stringify({
    permissions: [
      { id: "p1", name: "orders.cancel", table: "orders", description: "Cancel an order" },
      { id: "p2", name: "delivery.cancel", table: "deliveries", description: "Cancel a delivery" },
    ],
  });
});

const open = () => renderApp("/projects/boutique/screens/hello/rows?branch=main");

describe("the rows of a table that are rows of a document", () => {
  it("shows the fields of each row beside its title", async () => {
    const screen = await open();
    await expect.element(screen.getByText("orders.cancel")).toBeVisible();
    await expect.element(screen.getByText("Cancel a delivery")).toBeVisible();
    await expect.element(screen.getByText("Table", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("What it allows", { exact: true })).toBeVisible();
  });

  it("turns a row into inputs with the pencil and writes it as one change with the check", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: "Modifier orders.cancel" }).click();
    await screen.getByRole("textbox", { name: "What it allows" }).fill("Cancel an order for good");
    await screen.getByRole("button", { name: "Enregistrer" }).click();
    await vi.waitFor(() => expect(written).toHaveLength(1));
    expect(written[0]?.permissions[0]).toEqual({
      id: "p1",
      name: "orders.cancel",
      table: "orders",
      description: "Cancel an order for good",
    });
    expect(written[0]?.permissions[1]?.name).toBe("delivery.cancel");
  });

  it("keeps the dropdown of a select with fixed options in normal type", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: "Modifier orders.cancel" }).click();
    const select = screen.getByRole("combobox", { name: "Table" });
    await expect.element(select).toBeVisible();
    expect(getComputedStyle(select.element()).fontFamily).not.toMatch(/mono/i);
  });

  it("drops what was typed when the cross is pressed", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: "Modifier orders.cancel" }).click();
    await screen.getByRole("textbox", { name: "What it allows" }).fill("Something else");
    await screen.getByRole("button", { name: "Annuler" }).click();
    await expect.element(screen.getByText("Cancel an order")).toBeVisible();
    expect(written).toEqual([]);
  });

  it("opens an empty row on top with the add, and saves it with an identifier of its own", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: "Add a permission" }).click();
    // A name is what the code asks for: no check without one.
    await expect.element(screen.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
    await screen.getByRole("textbox", { name: "Permission" }).fill("stock.adjust");
    await screen.getByRole("combobox", { name: "Table" }).selectOptions("orders");
    await screen.getByRole("button", { name: "Enregistrer" }).click();
    await vi.waitFor(() => expect(written).toHaveLength(1));
    const added = written[0]?.permissions[2];
    expect(added).toMatchObject({ name: "stock.adjust", table: "orders" });
    expect(added?.id).toMatch(/^[a-z0-9]{8}$/);
  });

  it("leaves the « Used by » cell of a row not saved yet empty", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: "Add a permission" }).click();
    await expect.element(screen.getByRole("textbox", { name: "Permission" })).toBeVisible();
    await expect.element(screen.getByText("Rien pour l'instant")).not.toBeInTheDocument();
    await expect.element(screen.getByText("Nothing yet")).not.toBeInTheDocument();
  });

  it("keeps the hidden label of the actions column inside the frame that scrolls", async () => {
    const screen = await open();
    await expect.element(screen.getByText("orders.cancel")).toBeVisible();
    // Absolute and alone, it sat at the far end of the table and made the whole page scroll sideways.
    const label = screen.getByText("Actions", { exact: true }).element();
    expect(getComputedStyle(label.closest("th") as Element).position).toBe("relative");
    expect(globalThis.document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });

  it("does not save a name that another row already has", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: "Add a permission" }).click();
    await screen.getByRole("textbox", { name: "Permission" }).fill("orders.cancel");
    await expect.element(screen.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
  });

  it("removes a row with the trash", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: "Retirer orders.cancel" }).click();
    await vi.waitFor(() => expect(written).toHaveLength(1));
    expect(written[0]?.permissions.map((one) => one.name)).toEqual(["delivery.cancel"]);
  });
});
