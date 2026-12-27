// The ground of the common table (#2398, no. 34): the frame, the frozen cells and the fade read
// `--table-bg`, and without it keep `--background`, so every other table looks as it did.
import "../../styles.css";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";

const PROBE = "rgb(1, 2, 3)";

function Grid({ ground }: { ground?: string }) {
  return (
    <div style={{ width: 500, ...(ground ? { "--table-bg": ground } : {}) }}>
      <TableFrame label="Probe" room="content" firstWidth="8rem" minWidth="1200px">
        <thead>
          <tr>
            <HeadCell frozen>Name</HeadCell>
            <HeadCell>Other title</HeadCell>
          </tr>
        </thead>
        <tbody>
          <tr>
            <RowHead>first</RowHead>
            <Cell>x</Cell>
          </tr>
        </tbody>
      </TableFrame>
    </div>
  );
}

afterEach(() => document.documentElement.classList.remove("dark"));

const ground = (element: Element) => getComputedStyle(element).backgroundColor;

describe("the ground of the common table", () => {
  it("is the ground of the page when nothing sets --table-bg, in both themes", async () => {
    for (const dark of [false, true]) {
      document.documentElement.classList.toggle("dark", dark);
      const { container, unmount } = await render(
        <>
          <span data-testid="page" className="bg-background" />
          <Grid />
        </>,
      );
      const expected = ground(container.querySelector("[data-testid=page]") as Element);
      expect(ground(page.getByRole("rowheader", { name: "first" }).element())).toBe(expected);
      expect(ground(page.getByRole("columnheader", { name: "Name" }).element())).toBe(expected);
      expect(ground(page.getByRole("columnheader", { name: "Other title" }).element())).toBe(
        expected,
      );
      await unmount();
    }
  });

  it("is the ground --table-bg gives, for the frozen cells and the fade", async () => {
    const { container } = await render(<Grid ground={PROBE} />);
    expect(ground(page.getByRole("rowheader", { name: "first" }).element())).toBe(PROBE);
    expect(ground(page.getByRole("columnheader", { name: "Name" }).element())).toBe(PROBE);
    expect(ground(page.getByRole("columnheader", { name: "Other title" }).element())).toBe(PROBE);
    const fade = container.querySelector("[class*='bg-linear-to-l']") as Element;
    expect(getComputedStyle(fade).backgroundImage).toContain(PROBE);
  });
});
