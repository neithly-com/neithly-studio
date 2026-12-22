import { describe, expect, it } from "vitest";

import { applyChanges, type Edit, editWorkflow } from "./edit";
import { readFile } from "./read-file";
import type { IndexedWorkflow, OutlineNode } from "./types";
import { walkOutline } from "./workflow";

// Feedback of 2026-12-21 (R29, R30, R35): the key a wait gets by itself passes the rule of a
// key, the event of a wait is chosen in the drawer, and what a return gives back is a form.

const PATH = "apps/api/src/orders/workflows/pay-order.workflow.ts";
const WORKFLOW = `import { waitFor, Workflow } from "@repo/workflow";

import { orderDeliveredEvent } from "#src/orders/events/order-delivered.event";
import { orderLostEvent } from "#src/orders/events/order-lost.event";

@Workflow({ slug: "pay-order", trigger: { type: "manual" } })
export class PayOrderWorkflow {
  async run(input: Input) {
    await waitFor(orderDeliveredEvent, { match: { order_id: input.order_id } });
    return { order: input.order_id, status: "paid" };
  }
}
`;

const known = [
  ["order-delivered", "orderDeliveredEvent", "order.delivered"],
  ["order-lost", "orderLostEvent", "order.lost"],
].map(([file, declaredAs, name]) => ({
  kind: "event",
  path: `apps/api/src/orders/events/${file}.event.ts`,
  declaredAs,
  name,
}));

const outline = (text: string) =>
  readFile(PATH, text).elements.find(
    (element): element is IndexedWorkflow => element.kind === "workflow",
  )!.outline;

function partOf<Kind extends OutlineNode["kind"]>(text: string, kind: Kind) {
  let found: OutlineNode | undefined;
  walkOutline(outline(text), (node) => {
    if (node.kind === kind && !found) found = node;
  });
  if (!found) throw new Error(`No part ${kind}`);
  return found as Extract<OutlineNode, { kind: Kind }>;
}

const edited = (text: string, edit: Edit) => {
  const result = editWorkflow(PATH, text, edit, known);
  if ("refused" in result) return { refused: result.refused };
  return applyChanges(text, result.changes);
};

describe("the key a wait has by itself (R29)", () => {
  // An event named by its own name: the key is read at once, with no index to name the event.
  const NAMED = WORKFLOW.replace("waitFor(orderDeliveredEvent,", 'waitFor("order.delivered",');

  it("has no dot, so that renaming it a little is not refused for the dots it had", () => {
    const wait = partOf(NAMED, "wait");
    expect(wait.key).toBe("wait:order_delivered");
    expect(
      edited(NAMED, { kind: "rename", at: wait.at.from, name: "wait:order_delivered_late" }),
    ).toContain('key: "wait:order_delivered_late"');
  });

  it("still refuses a key typed with a dot, and says what to write instead", () => {
    const wait = partOf(NAMED, "wait");
    expect(edited(NAMED, { kind: "rename", at: wait.at.from, name: "wait:order.late" })).toEqual({
      refused:
        "A key cannot hold a dot or end with a number such as #2: the engine uses them in its own keys. Write the words apart with _ or -.",
    });
  });
});

describe("the event a wait waits for (R30)", () => {
  const lost: Edit = {
    kind: "wait-event",
    at: 0,
    event: { local: "orderLostEvent", from: "#src/orders/events/order-lost.event" },
    name: "order.lost",
  };

  it("changes it as an emission's event is changed: the definition and its import", () => {
    const text = edited(WORKFLOW, { ...lost, at: partOf(WORKFLOW, "wait").at.from } as Edit);
    expect(text).toContain("await waitFor(orderLostEvent, {");
    expect(text).not.toContain("orderDeliveredEvent");
    expect(partOf(text as string, "wait").reference).toEqual({
      local: "orderLostEvent",
      from: "#src/orders/events/order-lost.event",
    });
  });

  it("changes nothing for the event it already waits for", () => {
    const at = partOf(WORKFLOW, "wait").at.from;
    const same = editWorkflow(
      PATH,
      WORKFLOW,
      {
        kind: "wait-event",
        at,
        event: { local: "orderDeliveredEvent", from: "#src/orders/events/order-delivered.event" },
        name: "order.delivered",
      },
      known,
    );
    expect(same).toEqual({ changes: [] });
  });

  it("is refused for a part that is no wait", () => {
    const at = partOf(WORKFLOW, "return").at.from;
    expect(edited(WORKFLOW, { ...lost, at } as Edit)).toEqual({
      refused: "An event to wait for is that of a Wait.",
    });
  });
});

describe("what a return gives back, field by field (R35)", () => {
  it("reads an object as fields, and another value as code", () => {
    expect(partOf(WORKFLOW, "return").payload).toMatchObject({
      fields: [{ name: "order" }, { name: "status" }],
    });
    const plain = WORKFLOW.replace('{ order: input.order_id, status: "paid" }', "input.order_id");
    expect(partOf(plain, "return").payload).toEqual({ code: "input.order_id" });
  });

  it("sets a field, adds one and takes one off", () => {
    const at = partOf(WORKFLOW, "return").at.from;
    const field = (name: string, value: Extract<Edit, { kind: "field" }>["value"]): Edit => ({
      kind: "field",
      in: "payload",
      at,
      name,
      value,
    });
    expect(edited(WORKFLOW, field("status", { fixed: "done" }))).toContain(
      'return { order: input.order_id, status: "done" };',
    );
    expect(edited(WORKFLOW, field("paid_at", { expression: "new Date()" }))).toContain(
      'status: "paid", paid_at: new Date() };',
    );
    expect(edited(WORKFLOW, field("status", undefined))).toContain(
      "return { order: input.order_id };",
    );
  });

  it("keeps an empty object when its last field goes, and writes one for a bare return", () => {
    const only = WORKFLOW.replace(', status: "paid"', "");
    const at = partOf(only, "return").at.from;
    expect(
      edited(only, { kind: "field", in: "payload", at, name: "order", value: undefined }),
    ).toContain("return {};");
    const bare = WORKFLOW.replace('return { order: input.order_id, status: "paid" };', "return;");
    const bareAt = partOf(bare, "return").at.from;
    expect(
      edited(bare, { kind: "field", in: "payload", at: bareAt, name: "id", value: { fixed: 1 } }),
    ).toContain("return { id: 1 };");
  });

  it("writes the whole value, as the JSON side does, and refuses a field of a value in code", () => {
    const at = partOf(WORKFLOW, "return").at.from;
    expect(
      edited(WORKFLOW, {
        kind: "whole",
        in: "payload",
        at,
        value: { expression: "{ ok: true }" },
      }),
    ).toContain("return { ok: true };");
    const plain = WORKFLOW.replace('{ order: input.order_id, status: "paid" }', "input.order_id");
    expect(
      edited(plain, {
        kind: "field",
        in: "payload",
        at: partOf(plain, "return").at.from,
        name: "a",
        value: { fixed: 1 },
      }),
    ).toEqual({
      refused: "This payload is not written field by field: change it in the Code view.",
    });
  });
});
