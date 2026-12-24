// The screens extensions bring (ADR 0090), opened as the console shows them: a page of the menu,
// a slot another extension fills, and a value written back as a draft of the branch.
import "./styles.css";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import type { Project, Repository } from "#src/api/generated/api.schemas";
import { signedIn } from "#src/test-fixtures";
import { linkedRepository, project as fixture } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const HEAD = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";
const SHA = "a".repeat(40);
const SETTINGS = "packages/hello/data/settings.json";

const repository: Repository = {
  ...linkedRepository,
  workspace: { defaultBranch: "main", branches: [{ name: "main", head: HEAD }] },
};
const project: Project = fixture;

const screens = {
  branch: "main",
  screens: [
    {
      extension: "hello",
      screen: {
        ui: 1,
        id: "settings",
        title: { key: "settings.title" },
        at: "ui.project-page@1",
        rank: 50,
        body: [
          {
            type: "text",
            text: { key: "settings.applies" },
          },
          {
            type: "field",
            document: "settings.json",
            path: "strict",
            label: { en: "Refuse when no rule", fr: "Refuser sans règle" },
            control: "toggle",
          },
          { type: "slot", at: "hello#settings.section@1", mode: "multiple" },
        ],
      },
    },
    {
      extension: "hello-teams",
      screen: {
        ui: 1,
        id: "teams",
        title: { en: "Teams", fr: "Équipes" },
        at: "hello#settings.section@1",
        rank: 50,
        body: [
          {
            type: "field",
            document: "settings.json",
            path: "team",
            label: { en: "Team column", fr: "Colonne d'équipe" },
            control: "text",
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
        rank: 60,
        body: [
          { type: "callout", text: "Profiles add up.", tone: "info" },
          { type: "badge", text: "extension", tone: "info" },
          {
            type: "list",
            document: "profiles.json",
            path: "profiles",
            item: [
              {
                type: "field",
                document: "profiles.json",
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
    {
      extension: "hello",
      screen: {
        ui: 1,
        id: "matrix",
        title: "Rights",
        at: "ui.project-page@1",
        rank: 70,
        body: [
          {
            type: "table",
            rows: { tool: "tables" },
            rowTitle: "Table",
            columns: [
              {
                type: "column",
                each: { document: "rights.json", path: "roles", key: "id", title: "name" },
                cells: ["read", "create", "update", "delete"].map((action, at) => ({
                  type: "field",
                  document: "rights.json",
                  path: `rules.{row}.{column}.${action}`,
                  label: action[0]!.toUpperCase() + action.slice(1),
                  control: "choice",
                  icon: ["eye", "plus", "pencil", "trash"][at],
                  options: [
                    { value: "none", label: "No rule", state: "none" },
                    {
                      value: "denied",
                      label: "Refused",
                      state: "denied",
                      hint: "Refused by the role",
                    },
                    { value: "all", label: "Everyone", tone: "success", mark: "dot" },
                    { value: "group", label: "Group", tone: "warning", mark: "triangle" },
                    { value: "own", label: "Their own", tone: "info", mark: "square" },
                  ],
                })),
              },
              { type: "slot", at: "hello#matrix.column@1", mode: "multiple" },
            ],
            legend: [{ text: "Dotted: no rule." }],
          },
        ],
      },
    },
    {
      extension: "hello-profiles",
      screen: {
        ui: 1,
        id: "profile-columns",
        title: "Profile columns",
        at: "hello#matrix.column@1",
        rank: 50,
        body: [
          {
            type: "column",
            each: {
              document: "rights.json",
              path: "profiles",
              key: "id",
              title: "name",
              badge: "kind",
            },
            cells: [
              {
                type: "field",
                document: "rights.json",
                path: "rules.{row}.{column}.read",
                label: "Read",
                control: "choice",
                icon: "eye",
                options: [{ value: "none", label: "No rule", state: "none" }],
              },
            ],
          },
        ],
      },
    },
  ],
  hidden: [],
  problems: [],
  // One file per language, keys in the screens: "hello-teams" still writes `{ en, fr }`.
  documents: [],
  locales: [
    {
      extension: "hello",
      messages: {
        en: { "settings.title": "Hello settings", "settings.applies": "Applies to every table." },
        fr: {
          "settings.title": "Réglages de Hello",
          "settings.applies": "S'applique à toutes les tables.",
        },
      },
    },
  ],
  stale: false,
};

let written: { path: string; content: string }[];
let document = JSON.stringify({ strict: false }, null, 2);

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
      sha: SHA,
      commit: HEAD,
      size: document.length,
      encoding: "utf-8",
      content: document,
    }),
  ),
  http.put("*/projects/:projectId/extension-screens/documents", async ({ request }) => {
    const body = (await request.json()) as { extension: string; file: string; value: unknown };
    const path = `packages/${body.extension}/data/${body.file}`;
    written.push({ path, content: JSON.stringify(body.value) });
    document = JSON.stringify(body.value, null, 2);
    return HttpResponse.json({ path, updatedAt: "2026-12-24T07:00:00.000Z" });
  }),
);

beforeEach(() => {
  written = [];
  document = JSON.stringify({ strict: false }, null, 2);
});

describe("the screens of extensions", () => {
  it("shows a page of the menu, with what another extension adds to it", async () => {
    const screen = await renderApp("/projects/boutique/screens/hello/settings?branch=main");
    await expect.element(screen.getByRole("heading", { name: "Réglages de Hello" })).toBeVisible();
    await expect.element(screen.getByText("S'applique à toutes les tables.")).toBeVisible();
    // What the other extension fills in, named for what it comes from.
    const section = screen.getByRole("region", { name: "Équipes" });
    await expect.element(section.getByText("Fourni par hello-teams")).toBeVisible();
    await expect.element(section.getByLabelText("Colonne d'équipe")).toBeVisible();
    // Its page is in the menu, under a group of its own.
    await expect.element(screen.getByRole("link", { name: "Réglages de Hello" })).toBeVisible();
    await page.screenshot({ path: "./.shots/extension-screen.png" });
  });

  it("writes a value as a draft of the branch, in the data of its own extension", async () => {
    const screen = await renderApp("/projects/boutique/screens/hello/settings?branch=main");
    const toggle = screen.getByRole("switch", { name: "Refuser sans règle" });
    // It waits for the value it changes.
    await expect.element(toggle).toBeEnabled();
    await toggle.click();
    await expect.poll(() => written.length).toBe(1);
    expect(written[0]?.path).toBe(SETTINGS);
    expect(JSON.parse(written[0]!.content)).toEqual({ strict: true });
  });

  it("draws the rows of a list, adds one and removes one, as a draft of the whole document", async () => {
    document = JSON.stringify({ profiles: [{ name: "Seller" }, { name: "Driver" }] });
    const screen = await renderApp("/projects/boutique/screens/hello/profiles?branch=main");
    await expect.element(screen.getByText("Profiles add up.")).toBeVisible();
    await expect
      .element(screen.getByRole("textbox", { name: "Name" }).first())
      .toHaveValue("Seller");
    await screen.getByRole("button", { name: "Add a profile" }).click();
    await expect.poll(() => written.length).toBe(1);
    expect(JSON.parse(written[0]!.content)).toEqual({
      profiles: [{ name: "Seller" }, { name: "Driver" }, { name: "New" }],
    });
    await expect.element(screen.getByRole("textbox", { name: "Name" }).nth(2)).toBeVisible();
    await screen.getByRole("button", { name: "Retirer" }).first().click();
    await expect.poll(() => written.length).toBe(2);
    expect(JSON.parse(written[1]!.content)).toEqual({
      profiles: [{ name: "Driver" }, { name: "New" }],
    });
    await page.screenshot({ path: "./.shots/extension-list.png" });
  });

  it("draws a grid of icons: rows from the tables, columns from a document and from another extension", async () => {
    document = JSON.stringify({
      roles: [{ id: "manager", name: "Manager" }],
      profiles: [{ id: "seller", name: "Seller", kind: "profile" }],
      rules: { clients: { manager: { read: "group", delete: "denied" } } },
    });
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        HttpResponse.json({
          branch: "main",
          head: HEAD,
          oldVersionColumns: [],
          truncated: false,
          problems: [],
          elements: ["orders", "clients"].map((name) => ({
            kind: "table",
            path: `packages/db/src/tables/${name}.table.ts`,
            at: { line: 1, column: 1 },
            declaredAs: name,
            name,
            columns: [],
          })),
        }),
      ),
    );
    const screen = await renderApp("/projects/boutique/screens/hello/matrix?branch=main");
    await expect.element(screen.getByText("Manager", { exact: true })).toBeVisible();
    // The column of another extension, with its badge.
    await expect.element(screen.getByText("Seller", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("profile", { exact: true })).toBeVisible();
    // A value of the document: the group scope on `clients`, read by its icon.
    await expect.element(screen.getByRole("button", { name: "Read: Group" }).first()).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Delete: Refused" })).toBeVisible();
    await page.screenshot({ path: "./.shots/extension-table.png" });
    // Choosing another option writes that one cell, in the document of the extension.
    await screen.getByRole("button", { name: "Read: Group" }).click();
    await screen.getByRole("menuitem", { name: "Their own" }).click();
    await expect.poll(() => written.length).toBe(1);
    expect(JSON.parse(written[0]!.content).rules.clients.manager.read).toBe("own");
  });

  it("shows a reader the value and does not let them change it", async () => {
    worker.use(
      http.get("*/session", () =>
        HttpResponse.json({ ...signedIn, account: { ...signedIn.account, role: "reader" } }),
      ),
    );
    const screen = await renderApp("/projects/boutique/screens/hello/settings?branch=main");
    await expect.element(screen.getByRole("heading", { name: "Réglages de Hello" })).toBeVisible();
    await expect.element(screen.getByRole("switch", { name: "Refuser sans règle" })).toBeDisabled();
  });

  it("says that the screen is gone when the branch no longer has it", async () => {
    const screen = await renderApp("/projects/boutique/screens/hello/nothing?branch=main");
    await expect
      .element(screen.getByText(/Cet écran n'existe pas sur la branche main/))
      .toBeVisible();
  });
});
