import { describe, expect, it } from "vitest";

import { applyChanges, editWorkflow } from "./edit";
import { stepDocOf } from "./edit-doc";
import { readFile } from "./read-file";
import type { IndexedWorkflow, OutlineNode } from "./types";
import { walkOutline } from "./workflow";

const PATH = "apps/api/src/orders/workflows/pay-order.workflow.ts";
const TEXT = `import { step, Workflow } from "@repo/workflow";

@Workflow({ slug: "pay-order", trigger: { type: "manual" } })
export class PayOrderWorkflow {
  async run(input: Input) {
    // Charges the card
    // once.
    await step("charge", () => input.order_id);
    await step("notify", () => 1);
  }
}
`;

/** Where the step of this key starts. */
function at(text: string, key: string) {
  const workflow = readFile(PATH, text).elements.find(
    (element): element is IndexedWorkflow => element.kind === "workflow",
  )!;
  let found: OutlineNode | undefined;
  walkOutline(workflow.outline, (node) => {
    if (node.kind === "step" && node.key === key) found = node;
  });
  return found!.at.from;
}

function write(text: string, key: string, doc: string) {
  const result = editWorkflow(PATH, text, { kind: "doc", at: at(text, key), doc });
  if ("refused" in result) throw new Error(result.refused);
  return applyChanges(text, result.changes);
}

describe("the documentation of a step, kept as comments above it (#515)", () => {
  it("reads the lines above a step, and nothing for a step with none", () => {
    expect(stepDocOf(PATH, TEXT, at(TEXT, "charge"))).toBe("Charges the card\nonce.");
    expect(stepDocOf(PATH, TEXT, at(TEXT, "notify"))).toBeUndefined();
  });

  it("writes it at the indentation of the step, replaces it, and takes it off when empty", () => {
    const added = write(TEXT, "notify", "Tells the customer.");
    expect(added).toContain('    // Tells the customer.\n    await step("notify", () => 1);');
    expect(stepDocOf(PATH, added, at(added, "notify"))).toBe("Tells the customer.");

    const replaced = write(added, "charge", "One line.");
    expect(replaced).toContain('    // One line.\n    await step("charge"');
    expect(replaced).not.toContain("Charges the card");

    const removed = write(replaced, "charge", "");
    expect(removed).toContain('  async run(input: Input) {\n    await step("charge"');
    expect(stepDocOf(PATH, removed, at(removed, "charge"))).toBeUndefined();
  });
});
