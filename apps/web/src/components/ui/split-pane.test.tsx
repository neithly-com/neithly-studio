// The bar between a source and its preview (R28 of the feedback of 21 Dec): dragged or moved with
// the arrows, it sizes the preview, which keeps that width; in a narrow space the panes are stacked
// and there is no bar.
import "../../styles.css";
import { beforeEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";

import { SplitPane } from "#src/components/ui/split-pane";
import { getPreferences } from "#src/lib/preferences";
import { resetTestPreferences } from "#src/test-language";

function Split({ width = 1000 }: { width?: number }) {
  return (
    <div style={{ display: "flex", width, height: 300 }}>
      <SplitPane
        id="test"
        label="Largeur de l'aperçu"
        start={<section aria-label="Source" className="min-w-0 flex-1" />}
        end={<section aria-label="Aperçu" className="min-w-0 flex-1" />}
      />
    </div>
  );
}

/** The mouse pressed on `element`, moved by `by` pixels, then let go. */
function drag(element: Element, by: number) {
  const box = element.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const at = (type: string, clientX: number) =>
    element.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true,
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        clientX,
        clientY: y,
      }),
    );
  at("pointerdown", x);
  at("pointermove", x + by / 2);
  at("pointermove", x + by);
  at("pointerup", x + by);
}

beforeEach(() => {
  resetTestPreferences();
});

describe("the bar between a source and its preview", () => {
  it("shares the width in two, and gives the preview what the bar is dragged away from", async () => {
    const screen = await render(<Split />);
    const preview = () => screen.getByRole("region", { name: "Aperçu" }).element();
    const bar = screen.getByRole("separator", { name: "Largeur de l'aperçu" });
    await expect.poll(() => Math.round(preview().getBoundingClientRect().width)).toBe(500);

    drag(bar.element(), -150);

    await expect.poll(() => preview().getBoundingClientRect().width).toBeCloseTo(650, -1);
    const source = screen.getByRole("region", { name: "Source" }).element();
    // The border of the preview takes the pixel it is drawn in.
    expect(source.getBoundingClientRect().width).toBeCloseTo(350, -1);
    expect(getPreferences().drawers["split:test"]).toBeCloseTo(650, -1);
  });

  it("is moved with the arrows, and a double click shares the width again", async () => {
    const screen = await render(<Split />);
    const preview = () => screen.getByRole("region", { name: "Aperçu" }).element();
    const bar = screen.getByRole("separator", { name: "Largeur de l'aperçu" });
    bar.element().focus();

    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    await expect.poll(() => preview().getBoundingClientRect().width).toBeCloseTo(468, -1);

    await bar.dblClick();
    await expect.poll(() => preview().getBoundingClientRect().width).toBeCloseTo(500, -1);
    expect(getPreferences().drawers).toEqual({});
  });

  it("stacks the panes in a narrow space, with no bar to drag", async () => {
    const screen = await render(<Split width={500} />);
    const source = screen.getByRole("region", { name: "Source" }).element();
    const preview = screen.getByRole("region", { name: "Aperçu" }).element();

    expect(preview.getBoundingClientRect().top).toBeGreaterThan(source.getBoundingClientRect().top);
    expect(getComputedStyle(document.querySelector("[role=separator]")!).display).toBe("none");
  });
});
