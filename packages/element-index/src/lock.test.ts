import { describe, expect, it } from "vitest";

import { applyChanges, type Edit, editWorkflow } from "./edit";
import { readFile } from "./read-file";
import type { IndexedWorkflow } from "./types";

// `lock(scope, value)`: waits for its turn on a value, in a transaction block (ADR 0078).

const PATH = "apps/api/src/rentals/reserve-item.workflow.ts";

const file = (body: string) => `import { lock, Step, transaction, Workflow } from "@repo/workflow";

@Workflow({ slug: "reserve-item", version: 1, trigger: { type: "http" } })
export class ReserveItemWorkflow {
  async run(input: { item_id: string }) {
${body}
  }

  @Step({ transactional: true })
  async reserve(id: string) {
    await this.db.insert(reservationsTable).values({ item_id: id });
  }
}
`;

const LOCKED = file(`    await transaction("save", async () => {
      await lock("items", input.item_id);
      await this.reserve(input.item_id);
    });`);

const EMPTY = file(`    await transaction("save", async () => {});`);

const read = (text: string) => readFile(PATH, text);
const outlineOf = (text: string) => (read(text).elements[0] as IndexedWorkflow).outline;
/** Where the part of this key is, as the outline gives it: what an edit names a part by. */
const at = (text: string, key: string) => {
  const found = outlineOf(text).find((node) => "key" in node && node.key === key);
  if (!found) throw new Error(`no part ${key}`);
  return found.at.from;
};
const attempt = (text: string, edit: Edit) => {
  const result = editWorkflow(PATH, text, edit);
  return "refused" in result ? { refused: result.refused } : applyChanges(text, result.changes);
};

describe("reading a lock", () => {
  it("reads its scope and its value, in the block that holds it", () => {
    expect(outlineOf(LOCKED)).toMatchObject([
      {
        kind: "transaction",
        body: [
          { kind: "lock", scope: "items", value: { kind: "reference", code: "input.item_id" } },
          { kind: "step", key: "reserve" },
        ],
      },
    ]);
  });

  it("is a problem outside of a transaction, where the engine would let it go at once", () => {
    const text = file(`    await lock("items", input.item_id);`);
    expect(read(text).problems.map(({ code }) => code)).toContain("lock-outside-transaction");
    expect(read(LOCKED).problems.map(({ code }) => code)).not.toContain("lock-outside-transaction");
  });
});

describe("writing a lock", () => {
  const part = { kind: "lock", scope: "items", value: "input.item_id" } as const;

  it("adds it in a block, and imports it", () => {
    const text = file(`    await transaction("save", async () => {});`).replace(
      "import { lock, Step,",
      "import { Step,",
    );
    const added = attempt(text, { kind: "insert", place: { first: at(text, "save") }, part });
    expect(added).toContain('import { lock, Step, transaction, Workflow } from "@repo/workflow";');
    expect(added).toContain('      await lock("items", input.item_id);\n');
  });

  it("refuses it outside of a block, a scope that is no name, and no value", () => {
    expect(attempt(EMPTY, { kind: "insert", place: { first: "run" }, part })).toEqual({
      refused: expect.stringContaining("Transaction block"),
    });
    const place = { first: at(EMPTY, "save") };
    expect(
      attempt(EMPTY, { kind: "insert", place, part: { ...part, scope: "the items" } }),
    ).toHaveProperty("refused");
    expect(attempt(EMPTY, { kind: "insert", place, part: { ...part, value: "" } })).toHaveProperty(
      "refused",
    );
  });

  it("refuses a wrap with a lock whose scope or value is wrong, and a setting on another part", () => {
    const text = file(`    await this.reserve(input.item_id);`);
    const at = outlineOf(text)[0]?.at.from ?? -1;
    const wrap = (lock: { scope: string; value: string }) =>
      attempt(text, { kind: "wrap", at, in: "transaction", key: "save", lock });
    expect(wrap({ scope: "the items", value: "input.item_id" })).toHaveProperty("refused");
    expect(wrap({ scope: "items", value: "" })).toHaveProperty("refused");
    expect(wrap({ scope: "items", value: "input.item_id" })).toContain(
      'await lock("items", input.item_id);',
    );
    expect(attempt(text, { kind: "lock-scope", at, scope: "members" })).toHaveProperty("refused");
  });

  it("changes its scope and its value, and refuses a scope that is no name", () => {
    const [block] = outlineOf(LOCKED);
    const place = block?.kind === "transaction" ? (block.body[0]?.at.from ?? -1) : -1;
    expect(attempt(LOCKED, { kind: "lock-scope", at: place, scope: "members" })).toContain(
      'await lock("members", input.item_id);',
    );
    expect(
      attempt(LOCKED, { kind: "lock-value", at: place, value: { expression: "input.member_id" } }),
    ).toContain('await lock("items", input.member_id);');
    expect(attempt(LOCKED, { kind: "lock-scope", at: place, scope: "a b" })).toHaveProperty(
      "refused",
    );
  });
});
