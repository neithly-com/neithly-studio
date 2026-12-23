import { describe, expect, it } from "vitest";

import { editWorkflow, readFile } from "./index";
import type { OutlineNode } from "./types";

const PATH = "apps/api/src/orders/workflows/stock.workflow.ts";

/** A workflow that reads a row, goes on without it or not, then runs `body`. */
const workflowWith = (body: string, noRow = "") => `import { type Db, ordersTable } from "@repo/db";
import { Step, WorkflowError } from "@repo/workflow";
import { eq } from "drizzle-orm";

@Workflow({ slug: "stock", trigger: { type: "manual" } })
export class StockWorkflow {
  constructor(@Inject(WORKFLOW_DB) private readonly db: Db) {}

  async run(input: { id: string; lines: string[] }) {
    const order = await this.order(input.id);
${body}
  }

  @Step()
  async order(orderId: string) {
    const [row] = await this.db.select().from(ordersTable).where(eq(ordersTable.id, orderId)).limit(1);
${noRow}    return row ?? null;
  }
}
`;

const outlineOfText = (text: string): OutlineNode[] => {
  const element = readFile(PATH, text).elements.find((each) => each.kind === "workflow");
  return element?.kind === "workflow" ? element.outline : [];
};
const condition = (text: string) => outlineOfText(text).find((node) => node.kind === "if");

const READS = `    if (order.total > 100) {
      throw new WorkflowError(400, 'No');
    }`;

describe("a condition on a row that may be missing", () => {
  it("is marked, with the name and where its read is", () => {
    expect(condition(workflowWith(READS))).toMatchObject({ missing: { name: "order" } });
  });

  it("is not marked when the read fails without a row", () => {
    const fails = '    if (!row) throw new WorkflowError(404, "Unknown");\n';
    expect(condition(workflowWith(READS, fails))).not.toHaveProperty("missing");
  });

  it.each([
    "    if (!order) return {};\n",
    "    const total = order?.total;\n",
    "    if (order) {\n      throw new WorkflowError(400, 'No');\n    }\n",
    "    if (order === null) return {};\n",
  ])("is not marked when run guards the name: %s", (guard) => {
    const found = outlineOfText(workflowWith(guard + READS))
      .filter((node) => node.kind === "if")
      .filter((node) => "missing" in node && node.missing !== undefined);
    expect(found).toEqual([]);
  });

  it("writes the list a For each goes over", () => {
    const text = workflowWith("    for (const item of []) {\n      await this.order(item);\n    }");
    const loop = outlineOfText(text).find((node) => node.kind === "for");
    expect(loop).toMatchObject({ list: { code: "[]" } });
    const edited = editWorkflow(PATH, text, {
      kind: "over",
      at: loop!.at.from,
      value: { reference: "input.lines" },
    });
    expect(edited).toEqual({
      changes: [
        { from: text.indexOf("of []") + 3, to: text.indexOf("of []") + 5, insert: "input.lines" },
      ],
    });
  });
});

describe("a Return added with a name", () => {
  it("gives the name back, and refuses what is no name", () => {
    const text = workflowWith("");
    const add = (value: string) =>
      editWorkflow(PATH, text, {
        kind: "insert",
        place: { last: "run" },
        part: { kind: "return", value },
      });
    expect(JSON.stringify(add("order"))).toContain("return order;");
    expect(add("a.b")).toHaveProperty("refused");
  });
});

describe("what is not a read of a missing row", () => {
  it.each([
    [
      "a text that names it",
      `    if (input.id === "order.paid") {\n      throw new WorkflowError(400, 'No');\n    }`,
    ],
    [
      "a condition guarded by it",
      `    if (input.id && order) {\n      throw new WorkflowError(400, 'No');\n    }\n    if (order.total > 1) {\n      throw new WorkflowError(400, 'No');\n    }`,
    ],
  ])("is not marked: %s", (_, body) => {
    expect(condition(workflowWith(body))).not.toHaveProperty("missing");
  });
});

describe("a run that answers nothing", () => {
  const answer = (body: string) => {
    const element = readFile(PATH, workflowWith(body).replace('type: "manual"', 'type: "http"'))
      .elements[0];
    return element?.kind === "workflow" ? element.emptyAnswer : "none";
  };

  it("offers its last result, unless its last statement leaves it", () => {
    expect(answer("")).toEqual({ give: "order" });
    expect(answer("    return;")).toEqual({});
    expect(answer("    return; // done")).toEqual({});
    expect(answer("    throw new WorkflowError(400, 'No');")).toBeUndefined();
  });
});
