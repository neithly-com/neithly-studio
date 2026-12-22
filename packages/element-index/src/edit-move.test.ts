import { readFileSync } from "node:fs";
import { join } from "node:path";

import { formatFiles } from "@repo/generator";
import { describe, expect, it } from "vitest";

import { applyChanges, type Edit, editWorkflow } from "./edit";
import { kindOfPath, readFile } from "./read-file";
import { demoFiles } from "./test-corpus";
import type { IndexedWorkflow, OutlineNode } from "./types";
import { walkOutline } from "./workflow";

// Moving parts, putting them in a new block, taking a block off (#1106).

const PATH = "apps/api/src/orders/ship-order.workflow.ts";
const file = (
  body: string,
  imports = "emit, group, sleep, Step, transaction, Workflow",
) => `import { ${imports} } from "@repo/workflow";

@Workflow({ slug: "ship-order", trigger: { type: "manual" } })
export class ShipOrderWorkflow {
  async run(input: { order_id: string }) {
${body}
  }

  @Step()
  async reserve(id: string) {}

  @Step()
  async invoice(id: string) {
    return { id };
  }

  @Step()
  async notify(id: string) {}
}
`;
/** The body of `run` of a text that `file` made, its imports apart. */
const bodyOf = (text: string) =>
  text.slice(text.indexOf("order_id: string }) {\n") + 22, text.indexOf("\n  }\n\n  @Step"));

const outlineOf = (text: string, path = PATH) =>
  (readFile(path, text).elements.find(({ kind }) => kind === "workflow") as IndexedWorkflow)
    .outline;

/** Where the part of that key starts, or the first of that kind. */
const at = (text: string, name: string) => {
  let found: OutlineNode | undefined;
  walkOutline(outlineOf(text), (node) => {
    if (!found && (node.kind === name || ("key" in node && node.key === name))) found = node;
  });
  if (!found) throw new Error(`no part ${name}`);
  return found.at.from;
};
const edited = (text: string, edit: Edit) => {
  const result = editWorkflow(PATH, text, edit);
  if ("refused" in result) throw new Error(result.refused);
  return applyChanges(text, result.changes);
};
const refusal = (text: string, edit: Edit) => {
  const result = editWorkflow(PATH, text, edit);
  return "refused" in result ? result.refused : undefined;
};

const RESERVE = "    await this.reserve(input.order_id);";
const INVOICE = "    await this.invoice(input.order_id);";
const NOTIFY = "    await this.notify(input.order_id);";
const KEPT = "    const invoice = await this.invoice(input.order_id);";
const READS = "    await this.notify(invoice.id);";
const FLAT = file([RESERVE, INVOICE, NOTIFY].join("\n"));
const SAVE = file(`    await transaction("save", async () => {
      await this.reserve(input.order_id);
      await this.invoice(input.order_id);
    });
${NOTIFY}`);

describe("putting parts in a new block", () => {
  it.each([
    ["transaction", "save"],
    ["group", "both"],
  ] as const)("puts parts that follow each other in a %s, and imports it", (block, key) => {
    const text = file([RESERVE, INVOICE, NOTIFY].join("\n"), "Step, Workflow");
    const next = edited(text, {
      kind: "wrap",
      at: at(text, "reserve"),
      last: at(text, "invoice"),
      in: block,
      key,
    });
    expect(bodyOf(next)).toBe(`    await ${block}("${key}", async () => {
      await this.reserve(input.order_id);
      await this.invoice(input.order_id);
    });
${NOTIFY}`);
    expect(next).toMatch(new RegExp(`import \\{ (group, )?Step, (transaction, )?Workflow \\}`));
    expect(next).toContain(block);
  });

  it("puts one in a Try, with the comment above it and a template as it is", () => {
    const text = file(`    // Tells the buyer.
    await emit("order.told", {
      text: \`Hello
  you\`,
    });`);
    expect(bodyOf(edited(text, { kind: "wrap", at: at(text, "emit"), in: "try" }))).toBe(`    try {
      // Tells the buyer.
      await emit("order.told", {
        text: \`Hello
  you\`,
      });
    } catch {
    }`);
  });

  it("numbers the name of a block when it is taken", () => {
    const next = edited(SAVE, {
      kind: "wrap",
      at: at(SAVE, "notify"),
      in: "transaction",
      key: "save",
    });
    expect(next).toContain('transaction("save2"');
  });

  it("refuses what later parts would no longer read, naming both", () => {
    const text = file([KEPT, READS].join("\n"));
    const wrap = { kind: "wrap", at: at(text, "invoice"), in: "group", key: "g" } as const;
    expect(refusal(text, wrap)).toBe(
      "Not possible: notify uses the result of invoice. Move them together.",
    );
    expect(refusal(text, { ...wrap, last: at(text, "notify") })).toBeUndefined();
  });

  it.each([
    ['await sleep("1h", { key: "later" });', "sleep", /cannot pause/],
    ['await transaction("in", async () => {});', "in", /holds no other/],
    ["return { done: true };", "return", /no longer leave the same/],
  ])("does not put %s in a transaction", (line, name, why) => {
    const text = file(`    ${line}`);
    const wrap = { kind: "wrap", at: at(text, name), in: "transaction", key: "save" } as const;
    expect(refusal(text, wrap)).toMatch(why);
  });

  it("does not put one in a transaction inside another, nor a continue in a function", () => {
    const wrap = { kind: "wrap", in: "transaction", key: "deep" } as const;
    expect(refusal(SAVE, { ...wrap, at: at(SAVE, "reserve") })).toMatch(/holds no other/);
    const loop = file(`    for (const id of ["a"]) {
      if (id) {
        continue;
      }
${NOTIFY}
    }`);
    expect(refusal(loop, { kind: "wrap", at: at(loop, "code"), in: "group", key: "g" })).toMatch(
      /no longer leave the same/,
    );
    expect(refusal(loop, { kind: "wrap", at: at(loop, "for"), in: "group", key: "g" })).toBe(
      undefined,
    );
  });

  it("refuses parts of two blocks, or given last first", () => {
    const wrap = { kind: "wrap", in: "try" } as const;
    expect(refusal(SAVE, { ...wrap, at: at(SAVE, "invoice"), last: at(SAVE, "notify") })).toMatch(
      /do not follow each other/,
    );
    expect(refusal(FLAT, { ...wrap, at: at(FLAT, "notify"), last: at(FLAT, "reserve") })).toMatch(
      /do not follow each other/,
    );
  });
});

describe("moving parts", () => {
  it("moves one into a block, last or first, and out of it", () => {
    const into = edited(SAVE, {
      kind: "move",
      at: at(SAVE, "notify"),
      place: { after: at(SAVE, "invoice") },
    });
    expect(bodyOf(into)).toBe(`    await transaction("save", async () => {
      await this.reserve(input.order_id);
      await this.invoice(input.order_id);
      await this.notify(input.order_id);
    });`);
    const first = edited(SAVE, {
      kind: "move",
      at: at(SAVE, "notify"),
      place: { first: at(SAVE, "save") },
    });
    expect(bodyOf(first)).toContain(`async () => {
      await this.notify(input.order_id);
      await this.reserve(input.order_id);`);
    const out = edited(into, {
      kind: "move",
      at: at(into, "notify"),
      place: { after: at(into, "save") },
    });
    expect(out).toBe(SAVE);
  });

  it("moves several together up and down their own block", () => {
    const up = edited(FLAT, {
      kind: "move",
      at: at(FLAT, "invoice"),
      last: at(FLAT, "notify"),
      place: { first: "run" },
    });
    expect(bodyOf(up)).toBe([INVOICE, NOTIFY, RESERVE].join("\n"));
    const down = edited(FLAT, {
      kind: "move",
      at: at(FLAT, "reserve"),
      last: at(FLAT, "invoice"),
      place: { last: "run" },
    });
    expect(bodyOf(down)).toBe([NOTIFY, RESERVE, INVOICE].join("\n"));
  });

  it("writes nothing for a part put where it is", () => {
    const move = { kind: "move", at: at(FLAT, "invoice") } as const;
    for (const place of [{ after: at(FLAT, "reserve") }, { after: at(FLAT, "invoice") }]) {
      expect(edited(FLAT, { ...move, place })).toBe(FLAT);
    }
  });

  it("goes in a branch made for it", () => {
    const text = file(`    if (input.order_id) {
      await this.reserve(input.order_id);
    }
${NOTIFY}`);
    const next = edited(text, {
      kind: "move",
      at: at(text, "notify"),
      place: { first: at(text, "if"), branch: "else" },
    });
    expect(bodyOf(next)).toBe(`    if (input.order_id) {
      await this.reserve(input.order_id);
    } else {
      await this.notify(input.order_id);
    }`);
  });

  it("refuses to go before what it reads, or away from what reads it", () => {
    const text = file([KEPT, READS, '    await group("g", async () => {});'].join("\n"));
    expect(refusal(text, { kind: "move", at: at(text, "notify"), place: { first: "run" } })).toBe(
      "Not possible: invoice is not known at this place.",
    );
    for (const place of [{ after: at(text, "notify") }, { first: at(text, "g") }]) {
      expect(refusal(text, { kind: "move", at: at(text, "invoice"), place })).toBe(
        "Not possible: notify uses the result of invoice. Move them together.",
      );
    }
    const both = {
      kind: "move",
      at: at(text, "invoice"),
      last: at(text, "notify"),
      place: { first: at(text, "g") },
    } as const;
    expect(bodyOf(edited(text, both))).toBe(`    await group("g", async () => {
      const invoice = await this.invoice(input.order_id);
      await this.notify(invoice.id);
    });`);
  });

  it("refuses to be read as another variable of the same name", () => {
    const text = file(`    const invoice = await this.invoice(input.order_id);
    await group("g", async () => {
      const invoice = await this.invoice("other");
      await emit("told", { id: invoice.id });
    });
${READS}`);
    expect(
      refusal(text, { kind: "move", at: at(text, "notify"), place: { after: at(text, "emit") } }),
    ).toBe("Not possible: invoice is not known at this place.");
    const inner = (outlineOf(text)[1] as Extract<OutlineNode, { kind: "group" }>).body[0]!;
    expect(
      refusal(text, {
        kind: "move",
        at: inner.at.from,
        last: at(text, "emit"),
        place: { after: at(text, "g") },
      }),
    ).toBe("run already has a variable invoice.");
  });

  it("refuses a name that a block between takes: another variable, an error, a loop's", () => {
    const x = '    const x = await this.invoice("a");';
    for (const [block, name] of [
      ['await group("g", async () => {\n      const x = 1;\n    });', "g"],
      ["try {\n    } catch (x) {\n      await rollback();\n    }", "rollback"],
      ['for (const x of [1]) {\n      await emit("told", { x });\n    }', "emit"],
    ] as const) {
      const text = file(`${x}\n    ${block}`).replace("group,", "group, rollback,");
      const to = at(text, name);
      const place = name === "g" ? { first: to } : { after: to };
      expect(refusal(text, { kind: "move", at: at(text, "invoice"), place }), name).toBe(
        "run already has a variable x.",
      );
    }
    const text = file(`${x}
    switch (input.order_id) {
      case "a":
        const x = 1;
        await emit("told", { x });
        break;
    }`);
    const place = { first: at(text, "switch"), branch: "case:0" } as const;
    expect(refusal(text, { kind: "move", at: at(text, "invoice"), place })).toBe(
      "run already has a variable x.",
    );
  });

  it("refuses a failure before the parts of a case, or always done, but not one a try catches", () => {
    const fail = '    throw new WorkflowError(400, "No");';
    const text = file(`    switch (input.order_id) {
      case "a":
        await this.reserve("a");
        break;
      case "b":
        break;
    }
    try {
      await this.invoice("b");
    } catch {
      await this.notify("c");
    }
    if (input.order_id) {
  ${fail}
    }
    await emit("told", {});`).replace("group,", "group, WorkflowError,");
    const move = (place: Extract<Edit, { kind: "move" }>["place"]) =>
      refusal(text, { kind: "move", at: at(text, "fail"), place });
    expect(move({ first: at(text, "switch"), branch: "case:0" })).toMatch(/stays last/);
    expect(move({ first: at(text, "switch"), branch: "case:1" })).toBeUndefined();
    // Its catch takes the failure: what follows the try still runs.
    expect(move({ after: at(text, "invoice") })).toBeUndefined();
    expect(move({ first: at(text, "try"), branch: "finally" })).toMatch(/hides the error/);
    expect(move({ after: at(text, "notify") })).toBeUndefined();
  });

  it("refuses a return in a finally, and in a try of a case that something follows", () => {
    const always = file(`    if (input.order_id) {
      return { done: true };
    }
    try {
      await this.reserve("a");
    } finally {
      await this.notify("b");
    }`);
    const moved = { kind: "move", at: at(always, "return") } as const;
    expect(refusal(always, { ...moved, place: { after: at(always, "notify") } })).toMatch(
      /hides the error/,
    );
    const inCase = file(`    switch (input.order_id) {
      case "a":
        try {
          await this.reserve("a");
        } catch {}
        await this.notify("b");
        break;
    }
    return { done: true };`);
    expect(
      refusal(inCase, {
        kind: "move",
        at: at(inCase, "return"),
        place: { after: at(inCase, "reserve") },
      }),
    ).toMatch(/stays last/);
  });

  it("refuses a failure in a group that something follows, or that a finally holds", () => {
    const text = file(`    await group("last", async () => {
      await this.reserve("a");
    });
    await emit("told", {});
    try {
      await this.invoice("b");
    } finally {
      await group("always", async () => {
        await this.notify("c");
      });
    }
    throw new WorkflowError(400, "No");`).replace("group,", "group, WorkflowError,");
    const move = (after: string) =>
      refusal(text, { kind: "move", at: at(text, "fail"), place: { after: at(text, after) } });
    expect(move("reserve")).toMatch(/stays last/);
    expect(move("notify")).toMatch(/hides the error/);
    expect(move("invoice")).toBeUndefined();
  });

  it.each(["throw error;", "return;"])("refuses a failure whose catch ends with %s", (end) => {
    const text = file(`    try {
      await this.reserve("a");
    } catch (error) {
      ${end}
    }
${NOTIFY}
    throw new WorkflowError(400, "No");`).replace("group,", "group, WorkflowError,");
    const place = { after: at(text, "reserve") };
    const fail = text.indexOf("throw new WorkflowError");
    expect(refusal(text, { kind: "move", at: fail, place })).toMatch(/stays last/);
  });

  it("keeps a switch with a continue in its loop, and one with its own break goes", () => {
    const loop = (leave: string) =>
      file(`    for (const id of ["a"]) {
      switch (id) {
        case "a":
          await this.reserve(id);
          ${leave};
      }
    }
${NOTIFY}`);
    const next = loop("continue").replaceAll("(id)", '("a")');
    const on = { at: at(next, "switch") };
    const out = { after: at(next, "for") };
    expect(refusal(next, { kind: "move", ...on, place: out })).toMatch(/no longer leave the same/);
    expect(refusal(next, { kind: "wrap", ...on, in: "group", key: "g" })).toMatch(
      /no longer leave the same/,
    );
    const own = loop("break").replaceAll("(id)", '("a")');
    expect(
      refusal(own, { kind: "move", at: at(own, "switch"), place: { after: at(own, "for") } }),
    ).toBeUndefined();
  });

  it("takes a switch as a part: wrapped, moved, removed, another part added after it", () => {
    const text = file(`    switch (input.order_id) {
      default:
        await this.reserve("a");
    }
${NOTIFY}`);
    const on = { at: at(text, "switch") };
    expect(bodyOf(edited(text, { kind: "wrap", ...on, in: "group", key: "g" }))).toContain(
      '    await group("g", async () => {\n      switch (input.order_id) {\n        default:',
    );
    expect(bodyOf(edited(text, { kind: "move", ...on, place: { last: "run" } }))).toMatch(
      /^ {4}await this\.notify.*\n {4}switch/,
    );
    expect(bodyOf(edited(text, { kind: "remove", ...on }))).toBe(NOTIFY);
    const part = { kind: "group", key: "g" } as const;
    expect(bodyOf(edited(text, { kind: "insert", place: { after: on.at }, part }))).toMatch(
      /\n {4}\}\n {4}await group\("g"/,
    );
  });

  it("reads what a switch looks at out of its cases", () => {
    const text = file(`    const x = await this.invoice("a");
    switch (x.id) {
      case "a":
        const x = 1;
        await emit("told", { x });
    }`);
    const place = { after: at(text, "switch") };
    expect(refusal(text, { kind: "move", at: at(text, "invoice"), place })).toMatch(
      /uses the result of invoice/,
    );
  });

  it("keeps the code after it out of the comment that ends its line", () => {
    const text = file(`    await this.reserve("a"); // first
    switch (input.order_id) {
      case "p": await this.notify("b"); break;
    }`);
    const next = edited(text, {
      kind: "move",
      at: at(text, "reserve"),
      place: { first: at(text, "switch"), branch: "case:0" },
    });
    expect(next).toMatch(/\/\/ first\n\s*await this\.notify\("b"\); break;/);
  });

  it("refuses a block in itself, a pause in a transaction, a return before other parts", () => {
    expect(
      refusal(SAVE, {
        kind: "move",
        at: at(SAVE, "save"),
        place: { after: at(SAVE, "reserve") },
      }),
    ).toBe("A block does not go inside itself.");
    const text = SAVE.replace(
      NOTIFY,
      '    await sleep("1h", { key: "later" });\n    return { done: true };',
    );
    const place = { after: at(text, "reserve") };
    expect(refusal(text, { kind: "move", at: at(text, "later"), place })).toMatch(/cannot pause/);
    expect(refusal(text, { kind: "move", at: at(text, "return"), place })).toMatch(
      /no longer leave the same/,
    );
    expect(
      refusal(text, { kind: "move", at: at(text, "return"), place: { first: "run" } }),
    ).toMatch(/stays last/);
  });
});

describe("taking a block off its parts", () => {
  it("leaves its parts in its place, and its import goes", () => {
    const next = edited(SAVE, { kind: "unwrap", at: at(SAVE, "save") });
    expect(bodyOf(next)).toBe([RESERVE, INVOICE, NOTIFY].join("\n"));
    expect(next).toContain("{ emit, group, sleep, Step, Workflow }");
  });

  it("removes an empty one", () => {
    const text = file(`${RESERVE}\n    await group("g", async () => {});`);
    expect(bodyOf(edited(text, { kind: "unwrap", at: at(text, "g") }))).toBe(RESERVE);
    const said = file(`    // Later.\n    await group("g", async () => {}); // why\n${NOTIFY}`);
    expect(edited(said, { kind: "unwrap", at: at(said, "g") })).toMatch(
      /\/\/ Later\.\n\s*\/\/ why\n\s*await this\.notify/,
    );
  });

  it("keeps the comments in it, and refuses to lose one beside it", () => {
    const only = file(`    await group("g", async () => {
      // Nothing yet.
    });`);
    expect(bodyOf(edited(only, { kind: "unwrap", at: at(only, "g") }))).toBe("    // Nothing yet.");
    for (const beside of [
      "catch {\n      // Told already.\n    }",
      "finally {\n      // Done.\n    }",
    ]) {
      const text = file(`    try {\n  ${RESERVE}\n    } ${beside}`);
      expect(refusal(text, { kind: "unwrap", at: at(text, "try") })).toMatch(/would be lost/);
    }
  });

  it("refuses a Try that does something when it fails", () => {
    const text = file(`    try {
      await this.reserve(input.order_id);
    } catch {
      await this.notify(input.order_id);
    }`);
    expect(refusal(text, { kind: "unwrap", at: at(text, "try") })).toMatch(/when it fails/);
  });

  it("refuses one whose result is used, with a return, or with a name taken outside", () => {
    const wrapped = (before: string, inner: string) =>
      file(`${before}await group("g", async () => {
      ${inner}
    });
    const invoice = 1;`);
    const off = (text: string) => refusal(text, { kind: "unwrap", at: at(text, "g") });
    const plain = "await this.reserve(input.order_id);";
    expect(off(wrapped("    const given = ", plain))).toMatch(/result of this block is used/);
    expect(off(wrapped("    ", "return 1;"))).toMatch(/no longer leave the same/);
    expect(off(wrapped("    ", 'const invoice = await this.invoice("a");'))).toBe(
      "run already has a variable invoice.",
    );
    expect(off(wrapped("    ", plain))).toBeUndefined();
  });

  it("refuses what is not one of the three blocks", () => {
    expect(refusal(FLAT, { kind: "unwrap", at: at(FLAT, "reserve") })).toMatch(/Only a/);
  });
});

describe("every workflow of the demo", () => {
  const config = readFileSync(join(import.meta.dirname, "../../../.oxfmtrc.json"), "utf8");
  const formatted = async (path: string, content: string) =>
    (
      await formatFiles([
        { path: ".oxfmtrc.json", content: config },
        { path, content },
      ])
    )[1]?.content;

  it("comes back as it was once a part is put in a block and the block taken off", async () => {
    let made = 0;
    for (const { path, text } of demoFiles().filter((one) => kindOfPath(one.path) === "workflow")) {
      const nodes: OutlineNode[] = [];
      walkOutline(outlineOf(text, path), (node) => void nodes.push(node));
      for (const node of nodes) {
        const wrap = editWorkflow(path, text, {
          kind: "wrap",
          at: node.at.from,
          in: "group",
          key: "wrapped",
        });
        if ("refused" in wrap) continue;
        const wrapped = (await formatted(path, applyChanges(text, wrap.changes)))!;
        let block: OutlineNode | undefined;
        walkOutline(outlineOf(wrapped, path), (one) => {
          if (one.kind === "group" && one.key === "wrapped") block = one;
        });
        const back = editWorkflow(path, wrapped, { kind: "unwrap", at: block!.at.from });
        if ("refused" in back) throw new Error(`${path}: ${back.refused}`);
        expect(await formatted(path, applyChanges(wrapped, back.changes))).toBe(text);
        made += 1;
      }
    }
    expect(made).toBeGreaterThan(20);
  }, 60_000);
});
