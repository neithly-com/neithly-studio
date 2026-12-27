// The typed-table part inside the card of a screen, and the tab that holds only settings: one card
// with thin lines between rows, and the column of a form, not the whole width of the page.
import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";

import type { Project, Repository } from "#src/api/generated/api.schemas";
import { groups, SCOPE } from "#src/components/table-types/fixture";
import { linkedRepository, project as fixture } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const HEAD = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";
const SLOT = "neithly-com--permissions#tabs.tab@1";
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

const typed = { type: "typed-table", tableType: "groups", label: "Groups table", needs: [] };
const added = (id: string, title: string, body: unknown[]) => ({
  extension: SCOPE.key,
  screen: { ui: 1, id, title, at: SLOT, rank: 50, width: "form", body },
});
const screens = {
  branch: "main",
  screens: [
    {
      extension: SCOPE.key,
      screen: {
        ui: 1,
        id: "page",
        title: "Permissions",
        at: "ui.project-page@1",
        rank: 50,
        width: "wide",
        body: [
          {
            type: "tabs",
            label: "Sections",
            extend: { at: SLOT },
            tabs: [{ id: "own", label: "Own", body: [{ type: "text", text: "Own tab" }] }],
          },
        ],
      },
    },
    added("scope", "Scope", [
      { type: "section", title: "The groups", tone: "neutral", children: [typed] },
    ]),
    added("grid", "Grid", [
      { type: "picker", name: "role", label: "Role", rows: { tool: "type", type: "groups" } },
    ]),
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
  http.get("*/projects/:projectId/table-types", () =>
    HttpResponse.json({ branch: "main", types: [groups] }),
  ),
  http.get("*/projects/:projectId/repository/drafts", () =>
    HttpResponse.json({ branch: "main", head: HEAD, drafts: [] }),
  ),
);

const open = () => renderApp(`/projects/boutique/screens/${SCOPE.key}/page?branch=main`);
const widthOf = (element: Element) => element.getBoundingClientRect().width;

describe("a tab of settings", () => {
  it("draws its rows in the card of the screen, with lines and no box of their own (27 Dec)", async () => {
    const screen = await open();
    await screen.getByRole("tab", { name: "Scope" }).click();
    const link = screen.getByRole("link", { name: "equipes" });
    await expect.element(link).toBeVisible();
    const list = link.element().closest("ul")!;
    expect(getComputedStyle(list).borderTopWidth).toBe("0px");
    expect(getComputedStyle(list).borderTopLeftRadius).toBe("0px");
    expect(list.closest("section")).not.toBeNull();
    // The tag of the type is beside the table, in the row.
    expect(list.querySelector("li")?.textContent).toContain("Groupes");
  });

  it("takes the column of a form, and a tab that is not settings keeps the whole width", async () => {
    const screen = await open();
    await screen.getByRole("tab", { name: "Scope" }).click();
    const panel = screen.getByRole("tabpanel").element();
    expect(widthOf(panel)).toBeLessThanOrEqual(672);
    await screen.getByRole("tab", { name: "Grid" }).click();
    expect(widthOf(screen.getByRole("tabpanel").element())).toBeGreaterThan(672);
    await screen.getByRole("tab", { name: "Own" }).click();
    expect(widthOf(screen.getByRole("tabpanel").element())).toBeGreaterThan(672);
  });
});
