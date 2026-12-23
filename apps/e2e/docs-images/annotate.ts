/**
 * The one annotation style of the documentation: an orange outline with a white edge, so it reads
 * on the dark and on the light theme, numbered marks, and short labels. Drawn over the page just
 * before the screenshot.
 */
import type { Locator, Page } from "@playwright/test";

export type Mark = {
  target: Locator;
  /** The number of the step, shown in a disc on the outline. */
  step?: number;
  /** A sentence beside the outline. */
  label?: string;
  side?: "top" | "bottom" | "left" | "right";
  shape?: "frame" | "circle";
  padding?: number;
  /** Outline the text of the element, not its whole width: a line of code. */
  textOnly?: boolean;
  /** Between the outline and a label on its right, joined by a line when it is long. */
  gap?: number;
};

export type Box = { x: number; y: number; width: number; height: number };

const ORANGE = "#e8590c";

export async function annotate(page: Page, marks: Mark[]): Promise<void> {
  const drawn = [];
  for (const {
    target,
    padding = 4,
    shape = "frame",
    side = "right",
    textOnly,
    gap = 14,
    ...mark
  } of marks) {
    const box = textOnly ? await textBox(target) : await target.boundingBox();
    if (!box) {
      throw new Error(`Nothing to annotate: ${target.toString()}`);
    }
    drawn.push({ ...mark, shape, side, gap, box: grow(box, padding) });
  }
  await page.evaluate(
    ({ drawn: all, color }) => {
      const layer = document.createElement("div");
      layer.id = "docs-marks";
      // The top layer: a menu or a list of the page may be there, above any z-index.
      layer.popover = "manual";
      layer.style.cssText =
        "position:fixed;inset:0;width:100vw;height:100vh;margin:0;border:0;padding:0;" +
        "overflow:visible;background:transparent;pointer-events:none";
      document.body.append(layer);
      layer.showPopover();
      const add = (css: string, text = "") => {
        const element = document.createElement("div");
        element.style.cssText = `position:absolute;box-sizing:border-box;${css}`;
        element.textContent = text;
        layer.append(element);
        return element;
      };
      for (const { box, shape, side, step, label, gap } of all) {
        const radius = shape === "circle" ? "50%" : "10px";
        add(
          `left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px;` +
            `border:3px solid ${color};border-radius:${radius};` +
            "box-shadow:0 0 0 2px #fff,0 6px 18px rgb(0 0 0/.35)",
        );
        if (step !== undefined) {
          add(
            `left:${box.x - 14}px;top:${box.y - 14}px;width:28px;height:28px;border-radius:50%;` +
              `background:${color};color:#fff;border:2px solid #fff;` +
              "font:700 15px/24px system-ui,sans-serif;text-align:center",
            String(step),
          );
        }
        if (label) {
          const note = add(
            `background:${color};color:#fff;border:2px solid #fff;border-radius:8px;` +
              "padding:6px 10px;font:600 14px/1.35 system-ui,sans-serif;max-width:340px;" +
              "width:max-content;box-shadow:0 6px 18px rgb(0 0 0/.35)",
            label,
          );
          const { width, height } = note.getBoundingClientRect();
          const middle = box.y + box.height / 2 - height / 2;
          const at = {
            right: [box.x + box.width + gap, middle],
            left: [box.x - width - (step === undefined ? 14 : 28), middle],
            top: [box.x, box.y - height - 14],
            bottom: [box.x, box.y + box.height + 14],
          }[side];
          if (side === "right" && gap > 20) {
            add(
              `left:${box.x + box.width + 2}px;top:${box.y + box.height / 2 - 1}px;` +
                `width:${gap}px;height:3px;background:${color}`,
            );
            layer.append(note);
          }
          note.style.left = `${at[0]}px`;
          note.style.top = `${at[1]}px`;
        }
      }
    },
    { drawn, color: ORANGE },
  );
}

function textBox(target: Locator): Promise<Box> {
  return target.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
    // The indentation of a line of code is text too: it is left out of the outline.
    const indent = rects.length > 1 && !rects[0]?.width ? 1 : 0;
    const left = Math.min(...rects.slice(indent).map((rect) => rect.left));
    const right = Math.max(...rects.map((rect) => rect.right));
    const { y, height } = element.getBoundingClientRect();
    return { x: left - 4, y, width: right - left + 8, height };
  });
}

export async function clear(page: Page): Promise<void> {
  await page.evaluate(() => document.getElementById("docs-marks")?.remove());
}

export function grow({ x, y, width, height }: Box, by: number): Box {
  return { x: x - by, y: y - by, width: width + 2 * by, height: height + 2 * by };
}
