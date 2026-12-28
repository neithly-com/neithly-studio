// The colour of a row (#2398, sheet 6 of the mockups): hovered or chosen, the row is painted whole,
// the frozen cells included, which are opaque and used to cut it in two.
import "../../styles.css";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";

import { Cell, HeadCell, ROW_STATES, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";

function Grid({ card, states = true }: { card?: string; states?: boolean }) {
  return (
    <div style={{ width: 500, ...(card ? { "--table-bg": card } : {}) }}>
      <p>away</p>
      <span data-testid="hover" className="bg-row-hover" />
      <span data-testid="selected" className="bg-selected" />
      <span data-testid="page" className="bg-background" />
      <TableFrame label="Probe" room="content" firstWidth="8rem" minWidth="1200px">
        <thead>
          <tr>
            <HeadCell frozen>Name</HeadCell>
            <HeadCell>Other</HeadCell>
          </tr>
        </thead>
        <tbody>
          {["first", "second"].map((name, at) => (
            <tr
              key={name}
              data-state={at === 1 ? "selected" : undefined}
              className={states ? ROW_STATES : undefined}
            >
              <Cell className="sticky left-0 z-10" aria-label={`${name} box`}>
                [ ]
              </Cell>
              <RowHead className="left-20">{name}</RowHead>
              <Cell>{name} value</Cell>
            </tr>
          ))}
        </tbody>
      </TableFrame>
    </div>
  );
}

afterEach(() => document.documentElement.classList.remove("dark"));

const ground = (element: Element) => getComputedStyle(element).backgroundColor;
const colour = (container: Element, id: string) =>
  ground(container.querySelector(`[data-testid=${id}]`) as Element);
/** The pointer stays where the last test left it: put it off the table first. */
const pointerAway = () => userEvent.hover(page.getByText("away", { exact: true }));
const cellsOf = (name: string) => [
  page.getByRole("cell", { name: `${name} box` }).element(),
  page.getByRole("rowheader", { name }).element(),
  page.getByRole("cell", { name: `${name} value` }).element(),
];

describe("the colour of a row of the common table", () => {
  it("paints the whole hovered row, the frozen cells and the box cell too, in both themes", async () => {
    for (const dark of [false, true]) {
      document.documentElement.classList.toggle("dark", dark);
      const { container, unmount } = await render(<Grid />);
      await pointerAway();
      await userEvent.hover(page.getByRole("rowheader", { name: "first" }));
      const expected = colour(container, "hover");
      for (const cell of cellsOf("first")) expect(ground(cell)).toBe(expected);
      // The other row is not touched.
      expect(ground(page.getByRole("rowheader", { name: "second" }).element())).not.toBe(expected);
      await unmount();
    }
  });

  it("paints the whole chosen row, and the chosen colour wins over the hover", async () => {
    const { container } = await render(<Grid />);
    await pointerAway();
    const expected = colour(container, "selected");
    for (const cell of cellsOf("second")) expect(ground(cell)).toBe(expected);
    await userEvent.hover(page.getByRole("rowheader", { name: "second" }));
    for (const cell of cellsOf("second")) expect(ground(cell)).toBe(expected);
  });

  it("keeps the ground of the table for a row that asks for no state", async () => {
    const { container } = await render(<Grid states={false} />);
    await pointerAway();
    await userEvent.hover(page.getByRole("rowheader", { name: "first" }));
    const [box, head, value] = cellsOf("first");
    expect(ground(head as Element)).toBe(colour(container, "page"));
    expect(ground(box as Element)).toBe(colour(container, "page"));
    expect(ground(value as Element)).toBe("rgba(0, 0, 0, 0)");
  });

  it("leaves the ground of a card to a row at rest, and still paints it when hovered", async () => {
    const probe = "rgb(1, 2, 3)";
    const { container } = await render(<Grid card={probe} />);
    await pointerAway();
    const [box, head, value] = cellsOf("first");
    expect(ground(box as Element)).toBe(probe);
    expect(ground(head as Element)).toBe(probe);
    expect(ground(value as Element)).toBe("rgba(0, 0, 0, 0)");
    await userEvent.hover(page.getByRole("rowheader", { name: "first" }));
    for (const cell of cellsOf("first")) expect(ground(cell)).toBe(colour(container, "hover"));
  });
});
