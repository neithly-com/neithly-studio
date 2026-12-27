// A table with about 20 roles keeps its frame: the page never scrolls sideways, the name of the row
// and the titles of the columns stay in view (the common table, issue #2397).
import "./styles.css";
import { HttpResponse, http } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import type { Project, Repository } from "#src/api/generated/api.schemas";
import { linkedRepository, project as fixture } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const HEAD = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";
const repository: Repository = {
  ...linkedRepository,
  workspace: { defaultBranch: "main", branches: [{ name: "main", head: HEAD }] },
};
const project: Project = { ...fixture };

const role = {
  type: "column",
  each: {
    document: "rights.json",
    path: "roles",
    key: "id",
    title: "name",
    // As the Permissions extension says it: the badge of a system role, in the language of the owner.
    badges: [{ when: "system", text: "Système" }],
    bypass: { when: "system", text: "Passes every rule" },
  },
  cells: [
    {
      type: "field",
      document: "rights.json",
      path: "roles.{column}.{row}",
      label: "Rule",
      control: "choice",
      options: [
        { value: "none", label: "No rule", state: "none" },
        { value: "all", label: "Every row" },
      ],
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
        id: "named",
        title: "Named",
        at: "ui.project-page@1",
        width: "wide",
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
                  path: "table",
                  label: "Table",
                  control: "select",
                  from: { tool: "tables" },
                },
                {
                  type: "field",
                  document: "rights.json",
                  path: "description",
                  label: "What it allows",
                  control: "text",
                },
              ],
            },
            rowTitle: "Permission",
            columns: [role],
          },
        ],
      },
    },
    {
      extension: "hello",
      screen: {
        ui: 1,
        id: "plain",
        title: "Plain",
        at: "ui.project-page@1",
        width: "wide",
        rank: 75,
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
                  path: "table",
                  label: "Table",
                  control: "text",
                },
                {
                  type: "field",
                  document: "rights.json",
                  path: "description",
                  label: "What it allows",
                  control: "text",
                },
              ],
            },
            rowTitle: "Permission",
            columns: [role],
          },
        ],
      },
    },
    {
      // The rights: a row for each table of the project (the screen "Droits").
      extension: "hello",
      screen: {
        ui: 1,
        id: "rights",
        title: "Rights",
        at: "ui.project-page@1",
        width: "wide",
        rank: 77,
        body: [{ type: "table", rows: { tool: "tables" }, rowTitle: "Table", columns: [role] }],
      },
    },
    {
      extension: "hello",
      screen: {
        ui: 1,
        id: "heat",
        title: "Heat",
        at: "ui.project-page@1",
        width: "wide",
        rank: 90,
        body: [
          {
            type: "table",
            rows: { tool: "tables" },
            rowTitle: "Table",
            heat: { scale: [{ max: 0, tone: "neutral", label: "Nothing" }] },
            columns: [role],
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

// The same screen with its rows editable: the pencil turns a row into inputs, a dropdown of tables among them.
const editing = structuredClone(screens.screens[0]);
if (editing) {
  editing.screen.id = "editing";
  editing.screen.rank = 78;
  const table = editing.screen.body[0];
  if (table && "rows" in table && "document" in table.rows) {
    Object.assign(table.rows, { editable: true });
  }
  screens.screens.push(editing);
}

const names = ["Admin", "Manager", "Support", "User", "Accountant", "Logistics", "Seller"];
const roles = Array.from({ length: 20 }, (_, at) => ({
  id: `r${at}`,
  name: at < names.length ? (names[at] as string) : `Role number ${at + 1}`,
  ...(at === 0 ? { system: true } : {}),
}));
const permissions = (count: number) =>
  Array.from({ length: count }, (_, at) => ({
    id: `p${at}`,
    name:
      at === 3 ? "customer-accounts.merge-duplicate-profiles-and-history" : `orders.cancel-${at}`,
    table: "orders",
    description: "Cancel an order and give the money back to the customer",
  }));

let document = "{}";
let tables: string[] = [];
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
      elements: tables.map((name) => ({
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

afterEach(() => page.viewport(1280, 800));

/** The screen at 1366 px with `count` permissions and 20 roles. */
async function open(
  screen: "named" | "editing" | "plain" | "heat" | "rights",
  count: number,
  width = 1366,
  named = (at: number) => `orders-${at}`,
) {
  document = JSON.stringify({ roles, permissions: permissions(count) });
  tables = Array.from({ length: count }, (_, at) => named(at));
  await page.viewport(width, 800);
  return renderApp(`/projects/boutique/screens/hello/${screen}?branch=main`);
}

const frameOf = (table: Element) => table.closest("[class*='overflow-']") as HTMLElement;
const left = (element: Element) => element.getBoundingClientRect().left;

describe("a grid of fields with 20 roles", () => {
  it("scrolls inside its frame, keeping the name of the row in view", async () => {
    const screen = await open("named", 6);
    await expect.element(screen.getByRole("rowheader", { name: /orders.cancel-0/ })).toBeVisible();
    const frame = frameOf(screen.getByRole("table").element());
    // The roles come with their document, after the rows: wait for them.
    await expect.poll(() => frame.scrollWidth).toBeGreaterThan(frame.clientWidth);
    expect(globalThis.document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    const name = screen.getByRole("rowheader", { name: /orders.cancel-0/ }).element();
    const before = left(name);
    frame.scrollLeft = 600;
    await new Promise((done) => requestAnimationFrame(done));
    expect(left(name)).toBe(before);
  });

  it("keeps the page whole at 1024 px, the roles reached by scrolling the frame", async () => {
    const screen = await open("named", 6, 1024);
    await expect.element(screen.getByRole("rowheader", { name: /orders.cancel-0/ })).toBeVisible();
    const frame = frameOf(screen.getByRole("table").element());
    await expect.poll(() => frame.scrollWidth).toBeGreaterThan(frame.clientWidth);
    expect(globalThis.document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    expect(frame.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    const user = screen.getByRole("columnheader", { name: "User" }).element();
    frame.scrollLeft = frame.scrollWidth;
    await expect
      .poll(() => user.getBoundingClientRect().right)
      .toBeLessThanOrEqual(window.innerWidth);
  });

  it("keeps the titles of the columns in view too, once it is windowed", async () => {
    const screen = await open("named", 30);
    await expect.element(screen.getByRole("rowheader", { name: /orders.cancel-0/ })).toBeVisible();
    const frame = frameOf(screen.getByRole("table").element());
    const head = screen.getByRole("columnheader", { name: "Permission" }).element();
    const table = screen.getByRole("columnheader", { name: "Table" }).element();
    frame.scrollTop = 300;
    frame.scrollLeft = 500;
    const top = () => frame.getBoundingClientRect().top;
    await expect.poll(() => Math.abs(head.getBoundingClientRect().top - top())).toBeLessThan(3);
    await expect.poll(() => Math.abs(table.getBoundingClientRect().top - top())).toBeLessThan(3);
  });

  it("says how many rows and columns the table has when it draws only a window", async () => {
    const screen = await open("named", 30);
    await expect.element(screen.getByRole("rowheader", { name: /orders.cancel-0/ })).toBeVisible();
    const table = screen.getByRole("table").element();
    // 30 rows and the header; the title, 2 fields and 20 roles.
    expect(table.getAttribute("aria-rowcount")).toBe("31");
    expect(table.getAttribute("aria-colcount")).toBe("23");
  });
});

const CODE = /mono/i;
const whole = (element: Element) => element.getBoundingClientRect();
/** The roles whose title is entirely in the frame, to the right of the frozen column. */
const rolesInView = (screen: Awaited<ReturnType<typeof open>>, frame: HTMLElement) => {
  const first = screen.getByRole("columnheader").first().element().getBoundingClientRect();
  const edge = frame.getBoundingClientRect().right;
  return screen
    .getByRole("columnheader")
    .elements()
    .filter((head) => {
      const box = head.getBoundingClientRect();
      return (
        head.getAttribute("aria-hidden") === null &&
        box.width === 136 &&
        box.left >= first.right - 1 &&
        box.right <= edge
      );
    }).length;
};

describe("a table as the sheets of the common table draw it", () => {
  it("gives the name of a permission 176 px, as a role takes the room of a role (sheet 1)", async () => {
    const screen = await open("named", 6);
    const head = screen.getByRole("columnheader", { name: "Permission" });
    await expect.element(head).toBeVisible();
    // The roles come after the rows: until they are there the table has room to spare and stretches.
    const frame = frameOf(screen.getByRole("table").element());
    await expect.poll(() => frame.scrollWidth).toBeGreaterThan(frame.clientWidth);
    expect(whole(head.element()).width).toBe(176);
  });

  it.each(["named", "rights"] as const)(
    "shows 6 whole roles of the %s screen at 320 px of scroll, at 1366 px (sheet 2)",
    async (name) => {
      const screen = await open(name, 6);
      await expect.element(screen.getByRole("rowheader").first()).toBeVisible();
      const frame = frameOf(screen.getByRole("table").element());
      await expect.poll(() => frame.scrollWidth).toBeGreaterThan(frame.clientWidth);
      frame.scrollLeft = 320;
      await new Promise((done) => requestAnimationFrame(done));
      expect(rolesInView(screen, frame)).toBe(6);
    },
  );

  it("puts the title of a column at the foot of its cell, 3.5 rem high (sheet 1)", async () => {
    const screen = await open("named", 6);
    const head = screen.getByRole("columnheader", { name: "Permission" });
    await expect.element(head).toBeVisible();
    const cell = head.element();
    expect(getComputedStyle(cell).verticalAlign).toBe("bottom");
    const rem = Number.parseFloat(getComputedStyle(globalThis.document.documentElement).fontSize);
    expect(whole(cell).height).toBeGreaterThanOrEqual(3.5 * rem - 1);
    // The text sits on the bottom padding, not in the middle of the cell.
    const range = globalThis.document.createRange();
    range.selectNodeContents(cell);
    const gap = whole(cell).bottom - range.getBoundingClientRect().bottom;
    expect(gap).toBeLessThan(Number.parseFloat(getComputedStyle(cell).paddingBottom) + 4);
  });

  it("breaks a long name after a dot or a dash, never inside a word (sheet 3)", async () => {
    const screen = await open("named", 6);
    const head = screen.getByRole("rowheader", { name: /customer-accounts/ });
    await expect.element(head).toBeVisible();
    // The name is several text nodes (a `<wbr>` between them): walk the letters in order.
    const walker = globalThis.document.createTreeWalker(head.element(), NodeFilter.SHOW_TEXT);
    const range = globalThis.document.createRange();
    const lines: string[][] = [];
    let top = -1000;
    for (
      let text = walker.nextNode() as Text | null;
      text;
      text = walker.nextNode() as Text | null
    ) {
      for (let at = 0; at < text.length; at += 1) {
        range.setStart(text, at);
        range.setEnd(text, at + 1);
        const box = range.getBoundingClientRect();
        if (box.width === 0) continue;
        if (Math.abs(box.top - top) > 4) {
          lines.push([]);
          top = box.top;
        }
        lines.at(-1)?.push(text.data[at] ?? "");
      }
    }
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines.slice(0, -1)) expect(line.at(-1)).toMatch(/[.-]/);
  });

  it("writes the names of permissions and of tables in code type (sheet 3)", async () => {
    const named = await open("named", 6);
    const permission = named.getByRole("rowheader", { name: /orders.cancel-0/ });
    await expect.element(permission).toBeVisible();
    expect(getComputedStyle(permission.element()).fontFamily).toMatch(CODE);
    // The font of the letters themselves: the parent of the text, whatever wraps it.
    const table = named.getByRole("cell", { name: "orders", exact: true }).first().element();
    const letters = globalThis.document
      .createTreeWalker(table, NodeFilter.SHOW_TEXT)
      .nextNode()?.parentElement;
    expect(getComputedStyle(letters ?? table).fontFamily).toMatch(CODE);
    const description = named.getByRole("cell", { name: /Cancel an order/ }).first();
    expect(getComputedStyle(description.element()).fontFamily).not.toMatch(CODE);
    await named.unmount();
    const rights = await open("rights", 3);
    const row = rights.getByRole("rowheader", { name: "orders-0" });
    await expect.element(row).toBeVisible();
    expect(getComputedStyle(row.element()).fontFamily).toMatch(CODE);
  });

  it("writes the dropdown of table names in code type while a row is edited", async () => {
    const named = await open("editing", 6);
    await named.getByRole("button", { name: "Modifier orders.cancel-0" }).click();
    const select = named.getByRole("combobox", { name: "Table" });
    await expect.element(select).toBeVisible();
    expect(getComputedStyle(select.element()).fontFamily).toMatch(CODE);
    // The open list takes the same font, an option being drawn by the browser from its own style.
    const option = select.element().querySelector("option[value='orders']");
    expect(option && getComputedStyle(option).fontFamily).toMatch(CODE);
  });

  it("writes a plain text field named table in normal type, the name carrying no rule", async () => {
    const plain = await open("plain", 6);
    await expect.element(plain.getByRole("rowheader", { name: /orders.cancel-0/ })).toBeVisible();
    const cell = plain.getByRole("cell", { name: "orders", exact: true }).first().element();
    const letters = globalThis.document
      .createTreeWalker(cell, NodeFilter.SHOW_TEXT)
      .nextNode()?.parentElement;
    expect(getComputedStyle(letters ?? cell).fontFamily).not.toMatch(CODE);
  });

  it("shows the whole label of a system role beside its name (sheet 1)", async () => {
    const screen = await open("rights", 3);
    const admin = screen.getByRole("columnheader", { name: /Admin/ });
    await expect.element(admin).toBeVisible();
    const badge = admin.getByText("Système", { exact: true }).element();
    expect(badge.scrollWidth).toBeLessThanOrEqual(badge.clientWidth);
    expect(whole(badge).right).toBeLessThanOrEqual(whole(admin.element()).right);
    // On the line of its name, not wrapped under it.
    expect(whole(badge).height).toBeLessThan(26);
  });
});

describe("the permissions overview with 20 roles", () => {
  it("scrolls inside its frame, keeping names and titles in view", async () => {
    const screen = await open("heat", 12);
    await expect.element(screen.getByRole("rowheader", { name: /orders-0/ })).toBeVisible();
    const frame = frameOf(screen.getByRole("table").element());
    // The roles come with their document, after the rows: wait for them.
    await expect.poll(() => frame.scrollWidth).toBeGreaterThan(frame.clientWidth);
    expect(globalThis.document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    const name = screen.getByRole("rowheader", { name: /orders-0/ }).element();
    const before = left(name);
    frame.scrollLeft = 300;
    await new Promise((done) => requestAnimationFrame(done));
    expect(left(name)).toBe(before);
  });

  it("gives the whole name of a table cut short, as the grid of fields does", async () => {
    const long = "historique_des_interventions_techniques_annexes";
    const screen = await open("heat", 3, 1366, (at) => (at === 0 ? long : `orders-${at}`));
    const head = screen.getByRole("rowheader", { name: new RegExp(long) });
    await expect.element(head).toBeVisible();
    // A title is the whole value (`CutText`): a styled tooltip gives neither it nor a touch screen.
    expect(head.element().querySelector(`[title="${long}"]`)).not.toBeNull();
  });
});
