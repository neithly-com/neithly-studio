// A table read by its type, as the people are (ADR 0100): the table the project marked with a type of
// the extension, whatever it is called, for a picker, a select of tables and a read-only part.
import "./styles.css";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import type { Project, Repository, TableTypesTypesItem } from "#src/api/generated/api.schemas";
import { groups, SCOPE } from "#src/components/table-types/fixture";
import { linkedRepository, project as fixture } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const PERMISSIONS = "neithly-com--permissions";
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

const field = {
  type: "field",
  document: "scope.json",
  path: "groups.table",
  label: "Groups table",
  control: "select",
  from: { tool: "tables", type: "groups" },
};

const screens = {
  branch: "main",
  screens: [
    {
      extension: SCOPE.key,
      screen: {
        ui: 1,
        id: "typed",
        title: "Typed",
        at: "ui.project-page@1",
        rank: 80,
        body: [
          { type: "typed-table", tableType: "groups", label: "Groups", needs: ["name", "parent"] },
          field,
          { type: "picker", name: "group", label: "Group", rows: { tool: "type", type: "groups" } },
        ],
      },
    },
    {
      // A screen of another extension, that reads the types of Scope by naming it.
      extension: PERMISSIONS,
      screen: {
        ui: 1,
        id: "other",
        title: "Other",
        at: "ui.project-page@1",
        rank: 80,
        body: [
          {
            type: "typed-table",
            tableType: "groups",
            extension: SCOPE.key,
            label: "Groups of Scope",
            needs: ["name"],
          },
          {
            type: "picker",
            name: "group",
            label: "Group",
            rows: { tool: "type", type: "groups", extension: SCOPE.key },
          },
          {
            // Without the extension, the type of the screen's own extension: none here.
            type: "typed-table",
            tableType: "groups",
            label: "Own groups",
          },
        ],
      },
    },
  ],
  hidden: [],
  problems: [],
  documents: [
    {
      extension: SCOPE.key,
      declarations: [{ id: "scope", file: "scope.json", maxBytes: 100000, default: {} }],
    },
  ],
  locales: [],
  stale: false,
};

const typedGroups: TableTypesTypesItem = {
  ...groups,
  asked: [
    {
      extension: SCOPE,
      columns: [
        { ...groups.asked[0]!.columns[0]!, name: "name", label: "Name" },
        { ...groups.asked[0]!.columns[0]!, name: "parent", label: "Parent group", optional: true },
      ],
    },
  ],
  tables: [{ table: "equipes", id: "id", name: [], columns: { [SCOPE.key]: { name: "nom" } } }],
};

let types: TableTypesTypesItem[];
let unreadable = false;
let asked: { table: string; columns: string | null }[];

mockApi(
  http.get("*/projects", () => HttpResponse.json({ projects: [project] })),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
  http.get("*/projects/:projectId/extension-screens", () => HttpResponse.json(screens)),
  http.get("*/projects/:projectId/table-types", () =>
    unreadable
      ? HttpResponse.json({ problem: "unreachable" }, { status: 502 })
      : HttpResponse.json({ branch: "main", types }),
  ),
  http.get("*/projects/:projectId/repository/drafts", () =>
    HttpResponse.json({ branch: "main", head: HEAD, drafts: [] }),
  ),
  http.get("*/projects/:projectId/repository/drafts/file", () =>
    HttpResponse.json({ statusCode: 404, problem: "not_found" }, { status: 404 }),
  ),
  http.get("*/projects/:projectId/repository/file", ({ request }) =>
    HttpResponse.json({
      branch: "main",
      path: new URL(request.url).searchParams.get("path"),
      sha: "a".repeat(40),
      commit: HEAD,
      size: 2,
      encoding: "utf-8",
      content: "{}",
    }),
  ),
  http.get(
    "*/projects/:projectId/environments/:environmentId/tables/:table/rows",
    ({ request, params }) => {
      asked.push({
        table: params.table as string,
        columns: new URL(request.url).searchParams.get("columns"),
      });
      return HttpResponse.json({ rows: [{ id: "g1", nom: "Nord" }], total: 1 });
    },
  ),
);

beforeEach(() => {
  types = [typedGroups];
  unreadable = false;
  asked = [];
});

const open = () => renderApp(`/projects/boutique/screens/${SCOPE.key}/typed?branch=main`);

describe("a table read by its type", () => {
  it("shows the table the project marked, and the column that answers each need", async () => {
    const screen = await open();
    await expect.element(screen.getByRole("link", { name: "equipes" })).toBeVisible();
    await expect.element(screen.getByText("Name", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("nom", { exact: true })).toBeVisible();
    // The need the project did not match is said, not left blank.
    await expect.element(screen.getByText("Parent group", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("Pas encore de colonne")).toBeVisible();
  });

  it("links the marked table and the list of tables, in the row of the label", async () => {
    const screen = await open();
    await expect
      .element(screen.getByRole("link", { name: "equipes" }))
      .toHaveAttribute("href", expect.stringContaining("/database?table=equipes"));
    const all = screen.getByRole("link", { name: "Changer dans la liste des tables" });
    await expect.element(all).toBeVisible();
    await expect.element(all).toHaveAttribute("href", expect.stringMatching(/\/database$/));
    // The label, the table and the list of tables share one row of the settings form.
    const row = screen.getByRole("link", { name: "equipes" }).element().closest("li");
    expect(row?.textContent).toContain("Groups");
    expect(row?.textContent).toContain("Changer dans la liste des tables");
  });

  it("links each need that has a column to its table, and none that has no column", async () => {
    const screen = await open();
    const edit = screen.getByRole("link", { name: "Modifier dans la table" });
    // Only the matched need has one: the other says it has no column yet.
    await expect.element(edit).toBeVisible();
    await expect
      .element(edit)
      .toHaveAttribute("href", expect.stringContaining("/database?table=equipes"));
    expect(edit.elements()).toHaveLength(1);
  });

  it("says what each need is called in the language of the console, as the extension translates it (#2410)", async () => {
    const [column] = typedGroups.asked[0]!.columns;
    types = [
      {
        ...typedGroups,
        asked: [
          {
            extension: SCOPE,
            columns: [
              { ...column!, labels: { fr: "Nom" } },
              { ...typedGroups.asked[0]!.columns[1]!, labels: { en: "Parent" } },
            ],
          },
        ],
      },
    ];
    const screen = await open();
    await expect.element(screen.getByText("Nom", { exact: true })).toBeVisible();
    expect(screen.getByText("Name", { exact: true }).query()).toBeNull();
    // No French for the second: the text of the code, not that of English.
    await expect.element(screen.getByText("Parent group", { exact: true })).toBeVisible();
  });

  it("says so when the project has not marked a table with the type", async () => {
    types = [{ ...typedGroups, tables: [] }];
    const screen = await open();
    await expect
      .element(screen.getByText(/Le projet n.a pas encore marqué de table/))
      .toBeVisible();
  });

  it("lists only the tables of that type in a select of tables", async () => {
    const screen = await open();
    const select = screen.getByRole("combobox", { name: "Groups table" });
    await expect.element(select).toBeVisible();
    await select.click();
    await expect.element(screen.getByRole("option", { name: "equipes" })).toBeVisible();
    await expect.element(screen.getByRole("option", { name: "orders" })).not.toBeInTheDocument();
  });

  it("lists the rows of that table in a picker, by its identifier and the column of the need name", async () => {
    const screen = await open();
    await screen.getByRole("combobox", { name: "Group" }).click();
    await expect.element(screen.getByRole("option", { name: "Nord" })).toBeVisible();
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((one) => one.table === "equipes" && one.columns === "id,nom")).toBe(true);
  });

  it("asks nothing of a table while the project has none of that type", async () => {
    types = [{ ...typedGroups, tables: [] }];
    const screen = await open();
    await screen.getByRole("combobox", { name: "Group" }).click();
    await expect.element(screen.getByRole("option")).not.toBeInTheDocument();
    expect(asked).toEqual([]);
  });

  it("says the tables could not be read, instead of showing nothing", async () => {
    unreadable = true;
    const screen = await open();
    await expect.element(screen.getByText(/n.ont pas pu être lues/)).toBeVisible();
  });
});

describe("a table read by its type from another extension", () => {
  const openOther = () => renderApp(`/projects/boutique/screens/${PERMISSIONS}/other?branch=main`);

  it("reads the table of the named extension, not that of the screen's own", async () => {
    const screen = await openOther();
    await expect.element(screen.getByText("Groups of Scope")).toBeVisible();
    await expect.element(screen.getByRole("link", { name: "equipes" })).toBeVisible();
    await expect.element(screen.getByText("nom", { exact: true })).toBeVisible();
    // The same type, without naming the extension, is that of the screen's own: the project has none.
    await expect.element(screen.getByText("Own groups")).toBeVisible();
    await expect
      .element(screen.getByText(/Le projet n.a pas encore marqué de table/))
      .toBeVisible();
  });

  it("lists the rows of that table in a picker, by the column of the extension that asks", async () => {
    const screen = await openOther();
    await screen.getByRole("combobox", { name: "Group" }).click();
    await expect.element(screen.getByRole("option", { name: "Nord" })).toBeVisible();
    expect(asked.every((one) => one.table === "equipes" && one.columns === "id,nom")).toBe(true);
  });
});
