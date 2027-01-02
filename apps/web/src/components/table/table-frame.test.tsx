// The common table frame (issue #2397): what every table gets without asking for it. Written from the
// sheet of the common table: the frame scrolls, the page never; the name of the row stays in view; the
// frame is reachable by keyboard; an edge says that columns are left; a long name wraps, a long
// title is cut at three lines with its whole value at hand.
import "../../styles.css";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { isWindowed, WINDOW_FROM } from "#src/components/table/use-table-window";

const NEXT = /next columns|colonnes suivantes/i;
const frames = (container: Element) =>
  container.querySelector<HTMLElement>("div[class*='overflow-']");
const paint = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

function Grid({
  columns = 20,
  rows = 4,
  room = "content",
  busy = false,
  name = "orders.cancel",
  title = "Role",
  width = 700,
}: {
  columns?: number;
  rows?: number;
  room?: "content" | "window";
  busy?: boolean;
  name?: string;
  title?: string;
  width?: number;
}) {
  return (
    <div style={{ width }}>
      <TableFrame
        label="Rights"
        room={room}
        busy={busy}
        firstWidth="11rem"
        size={{ rows, columns }}
      >
        <thead>
          <tr>
            <HeadCell frozen>Permission</HeadCell>
            {Array.from({ length: columns }, (_, at) => (
              // eslint-disable-next-line react/no-array-index-key
              <HeadCell key={at} width={136} title={at === 0 ? title : `${title} ${at}`}>
                {at === 0 ? title : `${title} ${at}`}
              </HeadCell>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, row) => (
            // eslint-disable-next-line react/no-array-index-key
            <tr key={row}>
              <RowHead>{row === 0 ? name : `row-${row}`}</RowHead>
              {Array.from({ length: columns }, (_, at) => (
                // eslint-disable-next-line react/no-array-index-key
                <Cell key={at}>x</Cell>
              ))}
            </tr>
          ))}
        </tbody>
      </TableFrame>
    </div>
  );
}

afterEach(() => page.viewport(1280, 800));

describe("the frame of a table", () => {
  it("scrolls sideways inside itself, never the page", async () => {
    const { container } = await render(<Grid />);
    const frame = frames(container);
    expect(frame?.scrollWidth).toBeGreaterThan(frame?.clientWidth ?? 0);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });

  it("keeps the name of the row and the corner in view when it scrolls sideways", async () => {
    const { container } = await render(<Grid />);
    const frame = frames(container);
    const name = page.getByRole("rowheader", { name: /orders/ }).element();
    const corner = page.getByRole("columnheader", { name: "Permission" }).element();
    const at = [name.getBoundingClientRect().left, corner.getBoundingClientRect().left];
    if (frame) frame.scrollLeft = 900;
    await paint();
    expect([name.getBoundingClientRect().left, corner.getBoundingClientRect().left]).toEqual(at);
  });

  it("is reached by keyboard, with a name, only when it has something to scroll", async () => {
    const wide = await render(<Grid />);
    const frame = frames(wide.container);
    await expect.element(page.getByRole("region", { name: "Rights" })).toBeVisible();
    expect(frame?.tabIndex).toBe(0);
    await wide.unmount();
    const narrow = await render(<Grid columns={1} width={900} />);
    expect(frames(narrow.container)?.tabIndex).toBe(-1);
    expect(page.getByRole("region").elements()).toHaveLength(0);
  });

  it("marks the columns left at the right with a fade and an arrow, until the end", async () => {
    const { container } = await render(<Grid />);
    await expect.element(page.getByRole("button", { name: NEXT })).toBeVisible();
    const frame = frames(container);
    const before = frame?.scrollLeft ?? 0;
    await page.getByRole("button", { name: NEXT }).click();
    await expect.poll(() => frame?.scrollLeft ?? 0).toBeGreaterThan(before);
    if (frame) frame.scrollLeft = frame.scrollWidth;
    await expect.poll(() => page.getByRole("button", { name: NEXT }).elements().length).toBe(0);
    expect(container.querySelector("[class*='bg-linear-to-l']")).toBeNull();
  });

  it("shows no edge when every column fits", async () => {
    await render(<Grid columns={2} width={900} />);
    await paint();
    expect(page.getByRole("button", { name: NEXT }).elements()).toHaveLength(0);
  });

  it("says it is busy and dims its rows while it reads again", async () => {
    const { container } = await render(<Grid busy />);
    const table = container.querySelector("table");
    expect(table?.getAttribute("aria-busy")).toBe("true");
    expect(getComputedStyle(container.querySelector("tbody") as Element).opacity).toBe("0.6");
  });

  it("tells a reader the real size of a table drawn by window", async () => {
    const { container } = await render(<Grid rows={3} columns={5} />);
    const table = container.querySelector("table");
    expect(table?.getAttribute("aria-rowcount")).toBe("4");
    expect(table?.getAttribute("aria-colcount")).toBe("5");
    // The name is said once: by the region when the frame scrolls, else by the table.
    const named = container.querySelectorAll('[aria-label="Rights"]');
    expect(named).toHaveLength(1);
  });
});

describe("the cells of a table", () => {
  it("wraps the name of a row over lines, after a dot or a dash", async () => {
    await render(
      <Grid name="customer-accounts.merge-duplicate-profiles-and-history" width={400} />,
    );
    const name = page.getByRole("rowheader", { name: /customer-accounts/ }).element();
    expect(name.getBoundingClientRect().height).toBeGreaterThan(60);
    // The words stay whole for a reader and for a search: the break is a hint, not a character.
    expect(name.textContent).toBe("customer-accounts.merge-duplicate-profiles-and-history");
    expect(name.querySelectorAll("wbr").length).toBeGreaterThan(3);
  });

  it("cuts a long title at three lines and keeps its whole value", async () => {
    const long =
      "A very long name of a role that goes on and on and on, again and again, and again";
    await render(<Grid title={long} />);
    const cut = page.getByText(long, { exact: true }).element();
    expect(cut.getAttribute("title")).toBe(long);
    const line = Number.parseFloat(getComputedStyle(cut).lineHeight);
    expect(cut.getBoundingClientRect().height).toBeLessThanOrEqual(line * 3 + 1);
  });

  it("takes the height the window leaves, with its edge shown, as at the end of the scroll", async () => {
    await page.viewport(390, 800);
    const view = await render(<Grid room="window" rows={40} width={350} />);
    await expect.element(page.getByRole("button", { name: NEXT })).toBeVisible();
    // The fade and the arrow float over the frame: they are no room taken from it.
    const frame = frames(view.container) as HTMLElement;
    // Measured again once all is drawn: the first height is read before the arrow takes room.
    window.dispatchEvent(new Event("resize"));
    await paint();
    expect(frame.getBoundingClientRect().height).toBeGreaterThan(400);
  });

  it("keeps the titles in view going down only in a frame that scrolls itself", async () => {
    const tall = await render(<Grid room="window" rows={40} />);
    expect(
      getComputedStyle(tall.container.querySelector("thead th:nth-child(2)") as Element).position,
    ).toBe("sticky");
    await tall.unmount();
    const content = await render(<Grid rows={40} />);
    expect(
      getComputedStyle(content.container.querySelector("thead th:nth-child(2)") as Element)
        .position,
    ).not.toBe("sticky");
  });

  it("cuts the value of a cell with its whole value as a title", async () => {
    const { container } = await render(
      <table>
        <tbody>
          <tr>
            <Cell cut="orders.cancel.everything">orders.cancel.everything</Cell>
          </tr>
        </tbody>
      </table>,
    );
    expect(container.querySelector("td span")?.getAttribute("title")).toBe(
      "orders.cancel.everything",
    );
  });

  it("holds the words of a reader in its cell, so a far column never widens the page", async () => {
    // A scrolling box with no positioned element of its own: the cell is the only anchor the words
    // have, or they stand where the cell is, 3000 px out, beyond the reach of the box's scroll.
    await render(
      <div style={{ width: 500, overflowX: "auto" }}>
        <table style={{ width: 3000 }}>
          <tbody>
            <tr>
              <Cell>start</Cell>
              <Cell>
                <span className="sr-only">words of a reader</span>
              </Cell>
            </tr>
          </tbody>
        </table>
      </div>,
    );
    const cell = page.getByText("words of a reader").element().closest("td") as Element;
    expect(getComputedStyle(cell).position).toBe("relative");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });

  it("limits the first column to 7.5 rem on a phone", async () => {
    await page.viewport(390, 800);
    await render(<Grid width={358} />);
    const name = page.getByRole("rowheader", { name: /orders/ }).element();
    // The console sets its own size of text: count in rem, as the rule does.
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    expect(name.getBoundingClientRect().width).toBeLessThanOrEqual(7.5 * rem + 1);
    await page.viewport(1280, 800);
    await paint();
    expect(name.getBoundingClientRect().width).toBeGreaterThanOrEqual(11 * rem - 1);
  });
});

describe("the size from which a table is drawn by window", () => {
  it("is 400 cells, rows times columns", () => {
    expect(WINDOW_FROM).toBe(400);
    expect(isWindowed(20, 19)).toBe(false);
    expect(isWindowed(20, 20)).toBe(true);
    expect(isWindowed(400, 1)).toBe(true);
    expect(isWindowed(0, 500)).toBe(false);
  });
});
