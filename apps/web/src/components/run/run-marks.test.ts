import { type IndexedWorkflow, readFile } from "@repo/element-index";
import { describe, expect, it } from "vitest";

import { runMarks } from "#src/components/run/run-marks";

// A run laid on the views of its workflow (#559): each step of its journal finds its part of the
// code, a loop's turns and a key a function gives included.

const CODE = `import { group, sleep, step, Step, transaction } from "@repo/workflow";
import { Workflow } from "#src/workflows/workflow.decorator";

@Workflow({ slug: "pack-order", version: 1, trigger: { type: "http" } })
export class PackOrderWorkflow {
  async run(input: { skus: string[] }) {
    await this.reserve();
    for (const sku of input.skus) {
      await step("log", async () => sku);
    }
    for (const sku of input.skus) {
      await group(\`pick[\${sku}]\`, () => this.pick(sku));
    }
    await sleep("1h", { key: "cool_down" });
    await this.ship();
  }

  @Step()
  async reserve() {}

  @Step()
  async pick(sku: string) {
    return sku;
  }

  @Step()
  async ship() {}
}
`;

const workflow = readFile("apps/api/src/orders/pack-order.workflow.ts", CODE).elements.find(
  (element): element is IndexedWorkflow => element.kind === "workflow",
)!;

describe("the marks of a run on its workflow", () => {
  it("marks each step by its key, with the status the journal gives it", () => {
    const marks = runMarks(workflow.outline, [
      { key: "reserve", status: "completed" },
      { key: "cool_down", status: "pending" },
    ]);

    expect(Object.fromEntries(marks)).toEqual({
      reserve: { status: "completed", key: "reserve" },
      cool_down: { status: "pending", key: "cool_down" },
    });
  });

  it("marks a transaction block and the steps in it, each by its own row", () => {
    const code = CODE.replace(
      "await this.ship();",
      `await transaction("bill", async () => {
      await this.ship();
    });`,
    );
    const block = readFile("apps/api/src/orders/pack-order.workflow.ts", code).elements.find(
      (element): element is IndexedWorkflow => element.kind === "workflow",
    )!;

    const marks = runMarks(block.outline, [
      { key: "bill", status: "failed" },
      { key: "bill.ship", status: "failed" },
    ]);

    expect([...marks.keys()]).toEqual(["bill", "bill.ship"]);
  });

  it("gives a step of a loop the status of its last turn", () => {
    const marks = runMarks(workflow.outline, [
      { key: "log", status: "completed" },
      { key: "log#2", status: "completed" },
      { key: "log#3", status: "failed" },
    ]);

    expect(marks.get("log")).toEqual({ status: "failed", key: "log#3" });
  });

  it("finds a step under a key a function gives, whatever text it took", () => {
    const marks = runMarks(workflow.outline, [
      { key: "pick[a-1].pick", status: "completed" },
      { key: "pick[b.2].pick", status: "running" },
    ]);

    expect([...marks.values()]).toEqual([{ status: "running", key: "pick[b.2].pick" }]);
    expect([...marks.keys()]).toEqual(["pick[*].pick"]);
  });

  it("leaves out a step the code of the version does not have, and the parts not reached", () => {
    const marks = runMarks(workflow.outline, [
      { key: "reserve", status: "completed" },
      { key: "refund", status: "completed" },
    ]);

    expect([...marks.keys()]).toEqual(["reserve"]);
  });
});
