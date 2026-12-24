// A problem in the condition of a block, marked on the block in both views (#1116). The fake API
// and the texts it serves: fixtures.tsx.
import "../styles.css";
import { expect, it } from "vitest";

import { setPreferences } from "#src/lib/preferences";
import { renderApp } from "#src/testing";
import { served, SHIP_ORDER, SOON } from "#src/visual-edit/fixtures";

const RANDOM = "Math.random() > 0.5";

const file = (block: string) => `import { emit, Workflow } from "@repo/workflow";

@Workflow({ slug: "ship-order", name: "Ship an order", trigger: { type: "manual" }, emits: ["order.shipped"] })
export class ShipOrderWorkflow {
  async run() {
    ${block}
  }
}
`;

it.each([
  ["a loop", `while (${RANDOM}) {\n      await emit("order.shipped", {});\n    }`],
  ["an If", `if (${RANDOM}) {\n      await emit("order.shipped", {});\n    }`],
  [
    "a Switch",
    'switch (Math.random()) {\n      default:\n        await emit("order.shipped", {});\n    }',
  ],
])("marks %s for its condition, once, in the flowchart and in the stack", async (_, block) => {
  served.shipOrder = file(block);
  setPreferences({ editorView: "organigram" });
  const screen = await renderApp(`/projects/boutique/editor?path=${SHIP_ORDER}`, {
    keepPreferences: true,
  });
  const marks = screen.getByRole("img", { name: /^Erreur : .*Math\.random\(\)/ });
  await expect.element(marks, SOON).toBeVisible();
  expect(marks.elements()).toHaveLength(1);
  await screen.getByRole("button", { name: "Pile", exact: true }).click();
  await expect
    .element(
      screen
        .getByRole("list", { name: /ship-order/ })
        .getByRole("img", { name: /^Erreur : .*Math\.random\(\)/ }),
      SOON,
    )
    .toBeVisible();
  expect(marks.elements()).toHaveLength(1);
});
