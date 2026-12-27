// The header of a file of code: the chip that says how a workflow starts sits on the line of the
// name of the file (R34 of the feedback of 21 Dec: it was five pixels above it).
import "../styles.css";
import { describe, expect, it } from "vitest";

import { SHIP_ORDER, open } from "#src/visual-edit/fixtures";

describe("the header of a workflow file", () => {
  it("centres the trigger chip on the name of the file", async () => {
    const screen = await open(SHIP_ORDER);
    const name = screen.getByRole("heading", { level: 1 });
    await expect.element(name).toBeVisible();
    // The chip comes with the index of the file, a moment after its name.
    const chipOf = () =>
      name.element().parentElement!.querySelector("[data-element] span.inline-flex");
    await expect.poll(chipOf).not.toBeNull();
    const chip = chipOf()!;
    const middle = (element: Element) => {
      const box = element.getBoundingClientRect();
      return (box.top + box.bottom) / 2;
    };
    expect(Math.abs(middle(chip) - middle(name.element()))).toBeLessThan(1);
  });
});
