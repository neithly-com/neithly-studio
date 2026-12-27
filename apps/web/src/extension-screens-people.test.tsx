// A picker of « the people of the project » (#2262): the table, its label and its value come from the
// table that Dev says holds the people (ADR 0100), not from a name the extension wrote.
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
        id: "who",
        title: "One person",
        at: "ui.project-page@1",
        rank: 80,
        body: [{ type: "picker", name: "person", label: "Person", rows: { tool: "people" } }],
      },
    },
  ],
  hidden: [],
  problems: [],
  documents: [],
  locales: [],
  stale: false,
};

let asked: { table: string; columns: string | null }[];
let tablesAnswer: () => Response;

const column = (name: string) => ({ name, type: "text", nullable: false, hasDefault: false });
const tables = (people?: { id: string; displayName: string[]; blocked: string[] }) =>
  HttpResponse.json({
    tables: [
      {
        name: people ? "members" : "auth_users",
        columns: [column("uid"), column("full_name"), column("id"), column("name")],
        primaryKey: [],
        foreignKeys: [],
        ...(people ? { people } : {}),
      },
    ],
  });

mockApi(
  http.get("*/projects", () => HttpResponse.json({ projects: [project] })),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
  http.get("*/projects/:projectId/extension-screens", () => HttpResponse.json(screens)),
  http.get("*/projects/:projectId/environments/:environmentId/tables", () => tablesAnswer()),
  http.get(
    "*/projects/:projectId/environments/:environmentId/tables/:table/rows",
    ({ request, params }) => {
      const columns = new URL(request.url).searchParams.get("columns");
      asked.push({ table: params.table as string, columns });
      return HttpResponse.json({
        rows: [{ uid: "p1", id: "p1", full_name: "Camille Roche", name: "Camille Roche" }],
        total: 1,
      });
    },
  ),
);

beforeEach(() => {
  asked = [];
  tablesAnswer = () => tables({ id: "uid", displayName: ["full_name"], blocked: [] });
});

describe("the picker of the people of the project", () => {
  it("lists the table Dev says holds the people, by its identifier and its display name", async () => {
    const screen = await renderApp("/projects/boutique/screens/hello/who?branch=main");
    await screen.getByRole("combobox", { name: "Person" }).click();
    await expect.element(screen.getByRole("option", { name: "Camille Roche" })).toBeVisible();
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((one) => one.table === "members" && one.columns === "uid,full_name")).toBe(
      true,
    );
  });

  it("falls back on auth_users when Dev cannot say which table it is", async () => {
    tablesAnswer = () => HttpResponse.json({ problem: "unreachable" }, { status: 502 });
    const screen = await renderApp("/projects/boutique/screens/hello/who?branch=main");
    await screen.getByRole("combobox", { name: "Person" }).click();
    await expect.element(screen.getByRole("option", { name: "Camille Roche" })).toBeVisible();
    expect(asked.every((one) => one.table === "auth_users" && one.columns === "id,name")).toBe(
      true,
    );
  });
});
