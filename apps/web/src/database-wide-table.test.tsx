// The rows of a table with many columns, on the common table base (#2398, step 3, sheet 7 of the
// owner's approved mockups): the boxes and the key stay at the left when the frame scrolls
// sideways, the page is never widened, the titles stay in view only in a big table, and a long name
// wraps while a long value is cut with its whole text in its title.
import "./styles.css";
import { afterEach, describe, expect, it } from "vitest";
import { page as browser, userEvent } from "vitest/browser";

import {
  getListEnvironmentRowsMockHandler,
  getListProjectsMockHandler,
  getReadEnvironmentEngineMockHandler,
  getReadEnvironmentTablesMockHandler,
} from "#src/api/generated/api.msw";
import type { AdminTablesTablesItem } from "#src/api/generated/api.schemas";
import { engine, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const LONG_KEY = "ord_2026-12-05_FR-PARIS-000184_a-key-that-is-much-too-long-for-its-column";
// Only underscores: nothing but them (and a dot) may break it, never the middle of a word.
const SNAKE_KEY = "customer_reference_number_of_the_order.line_item";
const LONG_NOTE =
  "Client demande une livraison avant le 24 décembre, appeler le gardien de l'immeuble avant de monter";

const column = (name: string, type = "text", primaryKey = false) => ({
  name,
  type,
  notNull: primaryKey,
  hasDefault: false,
  primaryKey,
});

/** A table of a key and `count - 1` columns of text, the first of them holding a long note. */
function wide(name: string, count: number): AdminTablesTablesItem {
  return {
    name,
    columns: [
      column("id", "text", true),
      ...Array.from({ length: count - 1 }, (_, at) => column(at === 0 ? "notes" : `field_${at}`)),
    ],
    primaryKey: ["id"],
    foreignKeys: [],
  };
}

/** `total` rows, of which a page holds 50: the first key is long, the first note too. */
function rowsOf(table: AdminTablesTablesItem, total: number, offset: number) {
  return {
    total,
    rows: Array.from({ length: Math.min(50, total - offset) }, (_, at) => ({
      ...Object.fromEntries(table.columns.map((item) => [item.name, `${item.name} ${at}`])),
      id: at === 0 ? LONG_KEY : at === 2 ? SNAKE_KEY : `ord_${offset + at}`,
      notes: at === 0 ? LONG_NOTE : "RAS",
    })),
  };
}

const sizes: Record<string, [number, number]> = {
  // 898 rows by 25 columns: 22 450 cells, a big table.
  big: [898, 25],
  // 12 rows by 6 columns: 72 cells, a small one.
  small: [12, 6],
  // On each side of the threshold of 400 cells.
  edge399: [133, 3],
  edge400: [100, 4],
};
// One word of 400 characters, with nothing to break after: it runs over more than three lines of the
// widest column, and must still stop at three (120 fitted in two, which proved nothing).
const LONG_NAME = "a".repeat(400);
const all = [
  ...Object.entries(sizes).map(([name, [, count]]) => wide(name, count)),
  { ...wide("named", 3), columns: [column("id", "text", true), column(LONG_NAME), column("b")] },
];
const asked: Record<string, string>[] = [];

mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getReadEnvironmentEngineMockHandler(engine),
  getReadEnvironmentTablesMockHandler({ writes: true, tables: all }),
  getListEnvironmentRowsMockHandler(({ request, params }) => {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    asked.push(query);
    const [total] = sizes[params.table as string] ?? [12];
    const table = all.find((item) => item.name === params.table)!;
    return rowsOf(table, total ?? 0, Number(query.offset ?? 0));
  }),
);

const open = (table: string) =>
  renderApp(`/projects/boutique/environments/local/database?table=${table}`);

afterEach(() => browser.viewport(1280, 800));

/** The frame that scrolls: the keyboard stop that names the table, which only overflowing ones have. */
async function frameOf(screen: Awaited<ReturnType<typeof open>>, table: string) {
  const frame = screen.getByRole("region", { name: `Zone défilante des lignes de ${table}` });
  await expect.element(frame).toBeVisible();
  return frame.element() as HTMLElement;
}

const left = (element: Element) => element.getBoundingClientRect().left;
const pageIsWide = () => document.documentElement.scrollWidth > window.innerWidth;

describe.each([
  [1366, 800],
  [390, 800],
])("the rows of a table of 25 columns at %i px", (width, height) => {
  it("keeps the boxes and the key at the left of a frame that scrolls sideways, never the page", async () => {
    await browser.viewport(width, height);
    const screen = await open("big");
    const frame = await frameOf(screen, "big");
    const box = screen.getByRole("checkbox", { name: "Choisir la ligne ord_1" }).element();
    const key = screen.getByRole("rowheader", { name: "ord_1" }).element();
    const start = left(frame);
    const keyAt = left(key) - start;
    expect(pageIsWide()).toBe(false);

    frame.scrollLeft = 700;
    await expect.poll(() => frame.scrollLeft).toBeGreaterThan(300);
    // They stayed where they were, over what slid under them.
    expect(Math.abs(left(box) - start)).toBeLessThan(40);
    expect(Math.abs(left(key) - start - keyAt)).toBeLessThan(2);
    // A column that is not the key went out of view.
    const far = screen.getByRole("columnheader", { name: /\bfield_2\b/ });
    expect(left(far.element())).toBeLessThan(start + keyAt);
    expect(pageIsWide()).toBe(false);
  });
});

describe("the titles of the columns", () => {
  it("stay in view going down in a big table, whose frame scrolls itself", async () => {
    const screen = await open("big");
    const frame = await frameOf(screen, "big");
    const title = screen.getByRole("columnheader", { name: /notes/ }).element();
    expect(getComputedStyle(title).position).toBe("sticky");
    expect(frame.scrollHeight).toBeGreaterThan(frame.clientHeight);

    frame.scrollTop = 300;
    await expect.poll(() => frame.scrollTop).toBeGreaterThan(100);
    expect(
      Math.abs(title.getBoundingClientRect().top - frame.getBoundingClientRect().top),
    ).toBeLessThan(3);
  });

  it("are left free in a small table, which the page scrolls", async () => {
    const screen = await open("small");
    const title = screen.getByRole("columnheader", { name: /notes/ });
    await expect.element(title).toBeVisible();
    expect(getComputedStyle(title.element()).position).not.toBe("sticky");
  });

  it.each([
    ["edge399", "free"],
    ["edge400", "kept"],
  ])("%s: titles %s", async (table, kept) => {
    const screen = await open(table);
    const title = screen.getByRole("columnheader", { name: /notes/ });
    await expect.element(title).toBeVisible();
    expect(getComputedStyle(title.element()).position === "sticky").toBe(kept === "kept");
  });
});

describe("a long name and a long value", () => {
  it("wraps the key whole, and cuts a long value with its whole text in its title", async () => {
    await browser.viewport(1366, 800);
    const screen = await open("big");
    await frameOf(screen, "big");
    const key = screen.getByRole("rowheader", { name: LONG_KEY });
    await expect.element(key).toBeVisible();
    // On several lines, none of it cut: the whole key is the text of its cell.
    const short = screen.getByRole("rowheader", { name: "ord_1", exact: true }).element();
    expect(key.element().getBoundingClientRect().height).toBeGreaterThan(
      short.getBoundingClientRect().height * 1.5,
    );
    expect(key.element().scrollWidth).toBeLessThanOrEqual(key.element().clientWidth);

    const note = screen.getByTitle(LONG_NOTE).element();
    expect(getComputedStyle(note).textOverflow).toBe("ellipsis");
    expect(note.scrollWidth).toBeGreaterThan(note.clientWidth);
    expect(pageIsWide()).toBe(false);
  });
});

describe("the frozen zone", () => {
  /** How far the right edge of the key is from the left of the frame: the boxes and the key. */
  async function zone(screen: Awaited<ReturnType<typeof open>>) {
    const frame = await frameOf(screen, "big");
    const key = screen.getByRole("rowheader", { name: "ord_1", exact: true }).element();
    return { frame, width: () => key.getBoundingClientRect().right - left(frame) };
  }

  it("is the width of the sheet at 1366 px: the key starts at 144 px, not at the width of its type", async () => {
    await browser.viewport(1366, 800);
    const { width } = await zone(await open("big"));
    // 72 for the boxes and the button, 144 for the key, 1 for the border of the key.
    expect(width()).toBe(217);
  });

  it("follows the width the person sets for the key", async () => {
    await browser.viewport(1366, 800);
    const screen = await open("big");
    const { width } = await zone(screen);
    const before = width();
    const handle = screen.getByRole("separator", { name: "Largeur de la colonne id" });
    (handle.element() as HTMLElement).focus();
    for (let step = 0; step < 4; step += 1) await userEvent.keyboard("{ArrowRight}");
    await expect.poll(width).toBeGreaterThan(before + 20);
  });
});

describe("the key of a row", () => {
  it("wraps after a dot, a dash or an underscore only, never in the middle of a word", async () => {
    await browser.viewport(1366, 800);
    const screen = await open("big");
    await frameOf(screen, "big");
    const key = screen.getByRole("rowheader", { name: SNAKE_KEY }).element();
    // The line of each character: a change of line is a break, which must follow ., - or _.
    const range = document.createRange();
    const lines: number[] = [];
    const walker = document.createTreeWalker(key, NodeFilter.SHOW_TEXT);
    const characters: string[] = [];
    for (let at = walker.nextNode(); at; at = walker.nextNode()) {
      const value = at.textContent ?? "";
      for (let index = 0; index < value.length; index += 1) {
        range.setStart(at, index);
        range.setEnd(at, index + 1);
        lines.push(Math.round(range.getBoundingClientRect().top));
        characters.push(value[index]!);
      }
    }
    expect(new Set(lines).size).toBeGreaterThan(1);
    for (let index = 1; index < lines.length; index += 1) {
      if (lines[index] !== lines[index - 1]) expect(characters[index - 1]).toMatch(/[._-]/);
    }
  });
});

describe("what the table already did", () => {
  it("sorts by a column, takes a width, and hides a column, the key staying in front", async () => {
    const screen = await open("big");
    const frame = await frameOf(screen, "big");

    await screen.getByRole("button", { name: "Trier par notes" }).click();
    await expect.poll(() => asked.at(-1)?.sort).toBe("notes");

    const handle = screen.getByRole("separator", { name: "Largeur de la colonne notes" });
    const title = screen.getByRole("columnheader", { name: /notes/ }).element();
    const before = title.getBoundingClientRect().width;
    (handle.element() as HTMLElement).focus();
    for (let step = 0; step < 3; step += 1) await userEvent.keyboard("{ArrowRight}");
    await expect.poll(() => title.getBoundingClientRect().width).toBeGreaterThan(before + 10);

    await screen.getByRole("button", { name: "Actions sur la colonne notes" }).click();
    await screen.getByRole("menuitem", { name: "Masquer la colonne" }).click();
    expect(screen.getByRole("columnheader", { name: /notes/ }).elements()).toEqual([]);
    expect(screen.getByRole("rowheader", { name: LONG_KEY }).elements()).toHaveLength(1);
    expect(frame.isConnected).toBe(true);
  });
});

describe("a very long name of a column", () => {
  it("is cut at three lines, whole in its title, its sort button still reachable", async () => {
    const screen = await open("named");
    const sort = screen.getByRole("button", { name: `Trier par ${LONG_NAME}` });
    await expect.element(sort).toBeVisible();
    const text = sort.element().querySelector("[title]");
    expect(text?.getAttribute("title")).toBe(LONG_NAME);
    const lineHeight = Number.parseFloat(getComputedStyle(text!).lineHeight);
    expect(text!.getBoundingClientRect().height).toBeLessThanOrEqual(lineHeight * 3 + 1);
    // The cut is what holds it: the name would run over more than three lines without it (its
    // text is taller than its box), and the same text freed of the clamp is taller than three lines.
    expect(text!.scrollHeight).toBeGreaterThan(text!.clientHeight);
    const clamp = [...text!.classList].filter((name) => name.startsWith("line-clamp"));
    text!.classList.remove(...clamp);
    const freed = text!.getBoundingClientRect().height;
    text!.classList.add(...clamp);
    expect(freed).toBeGreaterThan(lineHeight * 3 + 1);
    // The button still works.
    await sort.click();
    await expect.poll(() => asked.at(-1)?.sort).toBe(LONG_NAME);
  });
});
