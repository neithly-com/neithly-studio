import { describe, expect, it } from "vitest";

import { applyChanges, type Edit, editWorkflow } from "./edit";
import { readFile } from "./read-file";
import type { IndexedWorkflow, OutlineNode } from "./types";
import { walkOutline } from "./workflow";

// What the editor warns of before anything runs: a loop that never ends, a call with no address,
// a read of any row (G24, G25, G29), and what the writer makes of a new lock and of a call to
// another application (G26, G30).

const PATH = "apps/api/src/parcels/track.workflow.ts";

const file = (run: string, { url = '"https://carrier.example/rates"', where = "" } = {}) =>
  `import { Inject } from "@nestjs/common";
import { type Db, parcelsTable } from "@repo/db";
import { lock, Step, transaction, WorkflowError } from "@repo/workflow";
import { httpRequest } from "@repo/workflow/runtime";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { Workflow } from "#src/workflows/workflow.decorator";
import { WORKFLOW_DB } from "#src/workflows/workflows.module";

@Workflow({
  slug: "track",
  trigger: { type: "manual" },
  input: z.object({ retries: z.int(), parcel_id: z.uuid() }),
})
export class TrackWorkflow {
  constructor(@Inject(WORKFLOW_DB) private readonly db: Db) {}

  async run(input: { retries: number; parcel_id: string }) {
${run}
  }

  @Step()
  async readParcel() {
    const [row] = await this.db.select().from(parcelsTable)${where}.limit(1);
    return row;
  }

  @Step()
  async askCarrier() {
    return httpRequest({ method: "GET", url: ${url} });
  }
}
`;

const problemsOf = (text: string) =>
  readFile(PATH, text).problems.map(({ code, key }) => `${code} ${key}`);
const loopsOf = (run: string) =>
  problemsOf(file(run, { where: ".where(eq(parcelsTable.id, 1))" })).filter((said) =>
    said.startsWith("endless-loop"),
  );

describe("a loop that never ends", () => {
  it.each([
    "while (true) { await this.askCarrier(); }",
    "const keep = true; while (keep) { await this.askCarrier(); }",
    "let keep = true; do { await this.askCarrier(); } while (keep);",
    "const most = 3; while (most > 0 && true) { await this.askCarrier(); }",
    "for (;;) { await this.askCarrier(); }",
    "while (true) { for (const one of [1]) { if (one) break; } await this.askCarrier(); }",
  ])("is told of a condition that always holds: %s", (run) => {
    expect(loopsOf(run)).toEqual(["endless-loop problem.loop.alwaysCut"]);
  });

  it.each([
    "while (input.retries > 0) { await this.askCarrier(); }",
    'let state = await this.readParcel(); while (state.status !== "sent") { await this.askCarrier(); }',
    "let done = input.retries > 0; while (!done) { await this.askCarrier(); }",
  ])("is told of a condition nothing in the loop changes: %s", (run) => {
    expect(loopsOf(run)).toEqual(["endless-loop problem.loop.unchangedCut"]);
  });

  it.each([
    'let state = await this.readParcel(); while (state.status !== "sent") { state = await this.readParcel(); }',
    "let done = false; while (!done) { done = await this.askCarrier(); }",
    "let left = 3; while (left > 0) { left--; await this.askCarrier(); }",
    "const queue = [1]; while (queue.length > 0) { queue.shift(); await this.askCarrier(); }",
    "const queue = [1]; while (queue.length > 0) { await this.askCarrier(queue); }",
    "for (let turn = 0; turn < 3; turn++) { await this.askCarrier(); }",
    "let n = 0; while (++n < 5) { await this.askCarrier(); }",
    "let left = 3; while (--left > 0) { await this.askCarrier(); }",
    "let left = 3; do { await this.askCarrier(); } while (--left);",
    "const page = makeCursor(); while (page.hasMore) { await page.next(); }",
    "const page = makeCursor(); while (!page.done) { await page.loadMore(); }",
    "const page = makeCursor(); const advance = async () => { await page.next(); }; while (page.hasMore) { await advance(); }",
    "const page = makeCursor(); async function advance() { await page.next(); } while (page.hasMore) { await advance(); }",
    "const controller = new AbortController(); while (!controller.signal.aborted) { controller.abort(); }",
    "const state = { done: false }; const stop = () => Object.assign(state, { done: true }); while (!state.done) { stop(); }",
    "while (true) { const sent = await this.askCarrier(); if (sent) break; }",
    "while (true) { if (await this.askCarrier()) return; }",
    'while (true) { await this.askCarrier(); throw new WorkflowError(409, "no"); }',
    "while (await this.readParcel()) { await this.askCarrier(); }",
    "while (false) { await this.askCarrier(); }",
    "const rows = [1]; for (const row of rows) { await this.askCarrier(); }",
  ])("is not told of one that can end: %s", (run) => {
    expect(loopsOf(run)).toEqual([]);
  });

  it("says nothing of the engine's cut for a loop that makes no step", () => {
    expect(loopsOf("let n = 0; while (true) { n = 1; }")).toEqual([
      "endless-loop problem.loop.always",
    ]);
  });
});

describe("an HTTP call and a read", () => {
  const run = "await this.readParcel(); await this.askCarrier();";
  const where = ".where(eq(parcelsTable.id, 1))";

  it.each(['"https://"', '"http://"', '""'])("is told of a call with no address: %s", (url) => {
    expect(problemsOf(file(run, { url, where }))).toContain("http-no-address problem.noAddress");
  });

  it.each(['"https://carrier.example"', "process.env.CARRIER_URL!", "`https://${input}`"])(
    "is not told of an address given: %s",
    (url) => {
      expect(problemsOf(file(run, { url, where }))).toEqual([]);
    },
  );

  it("is told of a read of one row with no condition, not of one that has one or an order", () => {
    expect(problemsOf(file(run))).toEqual(["read-no-condition problem.noCondition"]);
    expect(problemsOf(file(run, { where }))).toEqual([]);
    expect(problemsOf(file(run, { where: ".orderBy(parcelsTable.sent_at)" }))).toEqual([]);
  });
});

const partOf = (text: string, found: (node: OutlineNode) => boolean) => {
  const workflow = readFile(PATH, text).elements[0] as IndexedWorkflow;
  let part: OutlineNode | undefined;
  walkOutline(workflow.outline, (node) => {
    if (found(node)) part = node;
  });
  if (!part) throw new Error("no such part");
  return part;
};
const written = (text: string, edit: Edit) => {
  const result = editWorkflow(PATH, text, edit);
  if ("refused" in result) throw new Error(result.refused);
  return applyChanges(text, result.changes);
};
const addLock = (text: string) =>
  written(text, {
    kind: "insert",
    place: { first: partOf(text, (node) => node.kind === "transaction").at.from },
    part: { kind: "lock", scope: "items" },
  });

describe("a new « Wait for its turn » (G26)", () => {
  it("waits on the id of the input the code has", () => {
    const text = file('await transaction("save", async () => {});');
    expect(addLock(text)).toContain('await lock("parcels", input.parcel_id);');
  });

  it("waits on the row a step read before it, when the read is sure to give one", () => {
    const text = file(
      'const parcel = await this.readParcel(); await transaction("save", async () => {});',
    ).replace(
      "return row;",
      'if (!row) {\n      throw new WorkflowError(404, "none");\n    }\n    return row;',
    );
    expect(addLock(text)).toContain('await lock("parcels", parcel.id);');
  });
});

describe("a call to another application (G30)", () => {
  const request = (text: string) => {
    const step = partOf(text, (node) => node.kind === "step" && node.request !== undefined);
    return step as Extract<OutlineNode, { kind: "step" }>;
  };
  const to = (text: string, application: { slug: string; path: string }) =>
    written(text, { kind: "request", at: request(text).at.from, application });

  it("writes its address from the helper of the applications, and reads it back", () => {
    const text = to(file("await this.askCarrier();"), { slug: "billing", path: "rates" });
    expect(text).toContain('url: `${appUrl("billing")}/rates`');
    expect(text).toContain('import { appUrl } from "#src/apps/apps";');
    expect(request(text).request?.application).toEqual({ slug: "billing", path: "/rates" });
    expect(request(text).detail).toBe("GET billing/rates");
  });

  it("takes the import away with the last address that used it", () => {
    const text = to(file("await this.askCarrier();"), { slug: "billing", path: "/rates" });
    const outside = written(text, {
      kind: "request",
      at: request(text).at.from,
      url: { fixed: "https://" },
    });
    expect(outside).not.toContain("appUrl");
  });

  it("refuses a path that would end the text of the address", () => {
    const text = file("await this.askCarrier();");
    const at = request(text).at.from;
    const result = editWorkflow(PATH, text, {
      kind: "request",
      at,
      application: { slug: "billing", path: "/a`b" },
    });
    expect(result).toHaveProperty("refused");
  });
});
