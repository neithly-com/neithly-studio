// The CSV table and the preview of an import on the common table base (#2398, step 3, sheets 9a and
// 9b of the common table). Written from the sheets, not from the code: with 30 columns the number
// of the row stays in view at the scroll, the frame scrolls and never the page, a long value is cut
// with its whole value in a title, and the first 1,000 rows only are drawn.
import "../styles.css";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { CsvTable } from "#src/components/csv-table";
import { BulkRowsDialog } from "#src/components/database/bulk-rows-dialog";
import { showLanguage } from "#src/i18n/i18n";

const LONG = `${"a long value of a cell ".repeat(12)}the end`;
const COLUMNS = 30;
const csv = (rows: number, cell = (row: number, column: number) => `r${row}c${column}`) =>
  [
    Array.from({ length: COLUMNS }, (_, column) => `column_${column}`).join(","),
    ...Array.from({ length: rows }, (_, row) =>
      Array.from({ length: COLUMNS }, (_, column) => cell(row, column)).join(","),
    ),
  ].join("\n");

const wide = () => document.documentElement.scrollWidth > window.innerWidth;
const frameOf = (table: Element) => {
  const frame = table.closest<HTMLElement>("div.overflow-auto, div.overflow-x-auto");
  if (!frame) throw new Error("the table has no frame");
  return frame;
};

afterEach(() => page.viewport(1280, 800));

describe.each([1366, 390])("a CSV of 30 columns at %i px", (width) => {
  it("keeps the number of the row in view at the scroll, and the page whole", async () => {
    await showLanguage("en");
    await page.viewport(width, 800);
    const screen = await render(<CsvTable name="big.csv" text={csv(40)} />);
    const table = screen.getByLabelText("Rows of big.csv", { exact: true }).element();
    const frame = frameOf(table);
    expect(frame.scrollWidth).toBeGreaterThan(frame.clientWidth);
    expect(wide()).toBe(false);
    frame.scrollLeft = frame.scrollWidth;
    const number = screen.getByRole("rowheader").first().element();
    const left = frame.getBoundingClientRect().left;
    expect(number.getBoundingClientRect().left).toBeGreaterThanOrEqual(left - 1);
    expect(number.getBoundingClientRect().left).toBeLessThan(left + 130);
    // Only the number is frozen: the first column goes with the scroll.
    const first = screen.getByText("r0c0").first().element();
    expect(first.getBoundingClientRect().right).toBeLessThan(left);
    expect(wide()).toBe(false);
  });

  it("scrolls inside its frame and keeps the titles in view going down", async () => {
    await showLanguage("en");
    await page.viewport(width, 500);
    const screen = await render(<CsvTable name="big.csv" text={csv(200)} />);
    const table = screen.getByLabelText("Rows of big.csv", { exact: true }).element();
    const frame = frameOf(table);
    expect(frame.scrollHeight).toBeGreaterThan(frame.clientHeight);
    frame.scrollTop = 600;
    const title = screen.getByRole("columnheader", { name: "column_0" }).element();
    expect(title.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      frame.getBoundingClientRect().top - 1,
    );
    expect(title.getBoundingClientRect().top).toBeLessThan(frame.getBoundingClientRect().top + 20);
    expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(window.innerHeight + 1);
  });
});

describe("a long value of a CSV", () => {
  it("is cut, whole in its title, and does not widen its column", async () => {
    await showLanguage("en");
    const screen = await render(
      <CsvTable
        name="big.csv"
        text={csv(3, (row, column) => (row === 1 && column === 2 ? LONG : "x"))}
      />,
    );
    const cut = screen.getByText(LONG).element();
    expect(cut.scrollWidth).toBeGreaterThan(cut.clientWidth);
    // The column is fixed at 10 rem: the cut value fits in it, padding left, on one line.
    const td = cut.closest("td");
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    expect(td?.getBoundingClientRect().width).toBeCloseTo(10 * rem, 0);
    expect(cut.clientWidth).toBeLessThan(10 * rem);
    expect(cut.getBoundingClientRect().height).toBeLessThan(2 * rem);
    // Its whole value stays at hand in its title (`CutText`).
    expect(cut.getAttribute("title")).toBe(LONG);
  });

  it("keeps only its first 1,000 rows, and says it", async () => {
    await showLanguage("en");
    const screen = await render(<CsvTable name="big.csv" text={csv(1200)} />);
    expect(screen.getByRole("rowheader").elements()).toHaveLength(1000);
    await expect.element(screen.getByText(/The first 1,000 rows of 1,200/)).toBeVisible();
  });
});

describe("the preview of the rows to import", () => {
  const cell = (name: string, type = "text") => ({
    name,
    type,
    notNull: false,
    hasDefault: false,
    primaryKey: false,
  });
  const table = {
    name: "orders",
    columns: [cell("note"), cell("other")],
    primaryKey: [],
    foreignKeys: [],
  };

  it("cuts a long value with its whole value in a title, in a named frame that holds the page", async () => {
    await showLanguage("en");
    await page.viewport(390, 800);
    const screen = await render(
      <BulkRowsDialog
        table={table}
        revision={15}
        open
        onOpenChange={() => undefined}
        onAdd={async () => undefined}
        onAdded={() => undefined}
      />,
    );
    await screen
      .getByRole("textbox", { name: "Rows to import" })
      .fill(`note\tother\n${LONG}\tshort\n`);
    const preview = screen.getByLabelText("Preview of the rows to add", { exact: true });
    await expect.element(preview).toBeVisible();
    const cut = preview.getByText(LONG).element();
    expect(cut.scrollWidth).toBeGreaterThan(cut.clientWidth);
    // Its whole value stays at hand in its title (`CutText`).
    expect(cut.getAttribute("title")).toBe(LONG);
    // The number of the row stays at the left of a frame that scrolls and not the page.
    const frame = frameOf(preview.element());
    frame.scrollLeft = frame.scrollWidth;
    expect(
      screen.getByRole("rowheader").first().element().getBoundingClientRect().left,
    ).toBeGreaterThanOrEqual(frame.getBoundingClientRect().left - 1);
    expect(wide()).toBe(false);
  });
});
