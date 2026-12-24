import { describe, expect, it } from "vitest";

import { compareVersions } from "./compare-versions";
import { applyChanges, type Edit, editWorkflow, freeNamed, type NewPart } from "./edit";
import { readFile } from "./read-file";
import type { IndexedWorkflow } from "./types";

// `transaction(name, work)`: steps whose writes commit together, or not at all (ADR 0062).

const PATH = "apps/api/src/billing/validate-invoice.workflow.ts";

/** A workflow an event starts, whose `run` is the body given. */
const file = (
  body: string,
) => `import { emit, group, launch, rollback, sleep, step, Step, transaction, waitFor, Workflow } from "@repo/workflow";
import { httpRequest } from "@repo/workflow/runtime";

@Workflow({ slug: "validate-invoice", version: 1, trigger: { type: "event", event: "invoice.asked" } })
export class ValidateInvoiceWorkflow {
  async run(input: { invoice_id: string; site_id: string }) {
${body}
  }

  @Step({ transactional: true })
  async validate(id: string) {
    await this.db.update(invoicesTable).set({ status: "valid" }).where(eq(invoicesTable.id, id));
  }

  @Step({ transactional: true })
  async closeSite(id: string) {
    await this.db.update(sitesTable).set({ status: "closed" }).where(eq(sitesTable.id, id));
  }

  @Step({ attempts: 3, backoff: "2s" })
  async tellBank(id: string) {
    return httpRequest({ method: "POST", url: "https://bank.example/invoices" });
  }
}
`;

const BLOCK = file(`    await transaction("save", async () => {
      await this.validate(input.invoice_id);
      await this.closeSite(input.site_id);
      await emit("invoice.validated", { invoice_id: input.invoice_id });
    });`);

const read = (text: string) => readFile(PATH, text);
const outlineOf = (text: string) => (read(text).elements[0] as IndexedWorkflow).outline;
/** The problems about transactions of a `run`: their code, and the text they are on. */
const problemsOf = (body: string) => {
  const text = file(body);
  return read(text)
    .problems.filter(({ code }) => code.includes("transaction"))
    .map(({ code, severity, at }) => [severity, code, text.slice(at?.from, at?.to)]);
};
const edited = (text: string, edit: Edit) => {
  const result = editWorkflow(PATH, text, edit);
  if ("refused" in result) throw new Error(result.refused);
  return applyChanges(text, result.changes);
};

describe("reading a transaction", () => {
  it("reads it as a block that prefixes the keys of its steps", () => {
    expect(outlineOf(BLOCK)).toMatchObject([
      {
        kind: "transaction",
        key: "save",
        fullKey: "save",
        body: [
          { kind: "step", key: "validate", fullKey: "save.validate" },
          { kind: "step", key: "closeSite", fullKey: "save.closeSite" },
          { kind: "emit", event: "invoice.validated" },
        ],
      },
    ]);
    expect(read(BLOCK).problems.map(({ code }) => code)).not.toContain("effect-outside-step");
  });

  it("numbers one that comes back, and says that a return in it only leaves it", () => {
    const text = file(`    await transaction("save", async () => {
      return this.validate(input.invoice_id);
    });
    await transaction("save", async () => {});`);
    expect(outlineOf(text)).toMatchObject([
      {
        fullKey: "save",
        body: [
          { fullKey: "save.validate" },
          { kind: "return", leaves: "save", leavesTransaction: true },
        ],
      },
      { kind: "transaction", fullKey: "save#2", body: [] },
    ]);
  });

  it("takes a function named transaction from elsewhere for code", () => {
    const text = BLOCK.replace("transaction, waitFor", "waitFor").replace(
      "import { httpRequest }",
      'import { transaction } from "#src/db";\nimport { httpRequest }',
    );
    expect(outlineOf(text)).toMatchObject([{ kind: "code" }]);
  });
});

describe("checking a transaction", () => {
  const inBlock = (line: string) => `    await transaction("save", async () => {
      ${line}
    });`;

  it("finds nothing to say of steps, a group, a condition and an emission", () => {
    expect(
      problemsOf(
        inBlock(`await group("both", async () => {
        if (input.site_id) await this.closeSite(input.site_id);
      });
      await emit("invoice.validated", {});`),
      ),
    ).toEqual([]);
  });

  it.each([
    ['sleep("1h", { key: "later" })', "pause-in-transaction"],
    ['waitFor("invoice.paid", { key: "paid", timeout: "7d" })', "pause-in-transaction"],
    ['launch("remind", {})', "launch-in-transaction"],
    ['transaction("inner", async () => {})', "transaction-in-transaction"],
  ])("refuses %s in it, however deep, and takes it after", (call, code) => {
    expect(problemsOf(inBlock(`if (input.site_id) {\n await ${call};\n }`))).toEqual([
      ["error", code, call],
    ]);
    expect(
      problemsOf(`${inBlock("await this.validate(input.invoice_id);")}\n await ${call};`),
    ).toEqual([]);
  });

  it("refuses rollback in it, which a failure makes useless, but not in a catch around it", () => {
    const caught = (line: string) => `try {\n ${line}\n } catch {\n await rollback();\n }`;
    const step = "await this.validate(input.invoice_id);";
    expect(problemsOf(inBlock(caught(step)))).toEqual([
      ["error", "rollback-in-transaction", "rollback()"],
    ]);
    expect(problemsOf(caught(inBlock(step)))).toEqual([]);
  });

  it("says once what a block in a block holds", () => {
    const inner = `await transaction("inner", async () => {\n await sleep("1h");\n });`;
    expect(problemsOf(inBlock(inner)).map(([, code]) => code)).toEqual([
      "transaction-in-transaction",
      "pause-in-transaction",
    ]);
  });

  it("warns of an HTTP call and of attempts, of a method and of a step in place", () => {
    const method = "this.tellBank(input.invoice_id)";
    expect(problemsOf(inBlock(`await ${method};`))).toEqual([
      ["warning", "http-in-transaction", method],
      ["warning", "attempts-in-transaction", method],
    ]);
    expect(problemsOf(`    await ${method};`)).toEqual([]);
    const inPlace = 'step("ping", () => fetch("https://bank.example"), { attempts: 2 })';
    expect(problemsOf(inBlock(`await ${inPlace};`))).toEqual([
      ["warning", "http-in-transaction", inPlace],
      ["warning", "attempts-in-transaction", inPlace],
    ]);
    // One attempt, said or not, is what a step has there.
    expect(problemsOf(inBlock(`await step("one", () => 1, { attempts: 1 });`))).toEqual([]);
  });

  it("warns of a variable of outside changed in it, not of its own", () => {
    const run = (line: string) => `    let done = 0;\n${inBlock(line)}`;
    expect(problemsOf(run("done = await this.validate(input.invoice_id);"))).toEqual([
      ["warning", "assigned-in-transaction", "done = await this.validate(input.invoice_id)"],
    ]);
    expect(problemsOf(run("done++;"))).toEqual([["warning", "assigned-in-transaction", "done++"]]);
    expect(problemsOf(run("let own = 0;\n own += 1;\n own++;"))).toEqual([]);
  });

  it("warns of a list of outside added to, and of a name declared in another part of it", () => {
    const changed = (lines: string) =>
      problemsOf(`    const ids = [];
    let last;
    ${inBlock(lines)}`);
    expect(changed("ids.push(input.site_id);\n [last] = ids;\n ({ last } = ids);")).toEqual([
      ["warning", "assigned-in-transaction", "ids.push(input.site_id)"],
      ["warning", "assigned-in-transaction", "[last] = ids"],
      ["warning", "assigned-in-transaction", "{ last } = ids"],
    ]);
    expect(changed("const ids = [];\n ids.push(input.site_id);")).toEqual([]);
    for (const call of ["ids.list.push(1)", "ids.set(1, 2)", "ids.delete(1)"]) {
      expect(changed(`${call};`)).toEqual([["warning", "assigned-in-transaction", call]]);
    }
    // Neither a service of the file, nor a query.
    expect(changed("cart.add(1);\n this.cart.add(1);\n db.delete(sitesTable);")).toEqual([]);
    expect(changed("if (ids) {\n let last = 1;\n last = 2;\n }\n last = 3;")).toEqual([
      ["warning", "assigned-in-transaction", "last = 3"],
    ]);
  });

  it("asks no step to be transactional when only transactions call it", () => {
    const plain = (body: string) =>
      read(
        file(body)
          .replace("@Step({ transactional: true })\n  async validate", "@Step()\n  async validate")
          // Only a write that is wrong to do twice is asked to be in a transaction.
          .replace(
            '.update(invoicesTable).set({ status: "valid" }).where(eq(invoicesTable.id, id))',
            ".insert(invoicesTable).values({ id })",
          ),
      ).problems.map(({ code }) => code);
    const call = "await this.validate(input.invoice_id);";
    expect(plain(inBlock(call))).toEqual([]);
    expect(plain(call)).toEqual(["db-write-not-transactional"]);
    expect(plain(`${inBlock(call)}\n ${call}`)).toEqual(["db-write-not-transactional"]);
  });
});

describe("a write outside a transaction", () => {
  const warned = (write: string) =>
    read(
      `import { Step, Workflow } from "@repo/workflow";

@Workflow({ slug: "validate-invoice", version: 1, trigger: { type: "manual" } })
export class ValidateInvoiceWorkflow {
  async run() {
    await this.act();
  }

  @Step()
  async act() {
    ${write}
  }
}
`,
    ).problems.map(({ code, key }) => [code, key]);
  const twice = [["db-write-not-transactional", "problem.insertTwice"]];

  it("warns of a row that a repeated step adds twice, and says nothing of the option", () => {
    expect(warned("await this.db.insert(invoicesTable).values({ id: 1 });")).toEqual(twice);
  });

  it("warns of an update that computes from the column", () => {
    expect(warned("await this.db.update(sitesTable).set({ count: sql`count + 1` });")).toEqual([
      ["db-write-not-transactional", "problem.changeTwice"],
    ]);
  });

  it("is quiet for a write that ends the same when done again", () => {
    expect(warned("await this.db.delete(invoicesTable).where(eq(invoicesTable.id, 1));")).toEqual(
      [],
    );
    expect(warned('await this.db.update(sitesTable).set({ status: "closed" });')).toEqual([]);
    expect(
      warned('await this.db.update(sitesTable).set({ status: "closed" }).where(sql`id = 1`);'),
    ).toEqual([]);
    expect(
      warned("await this.db.insert(invoicesTable).values({ id: 1 }).onConflictDoNothing();"),
    ).toEqual([]);
  });
});

describe("writing a transaction", () => {
  const at = (text: string, key: string) => {
    const found = outlineOf(text).find((node) => "key" in node && node.key === key);
    if (!found) throw new Error(`no part ${key}`);
    return found.at.from;
  };
  const part: NewPart = { kind: "transaction", key: "save" };

  it("adds one with its import, then a step in it", () => {
    const empty = `import { Workflow } from "@repo/workflow";

@Workflow({ slug: "validate-invoice", version: 1, trigger: { type: "manual" } })
export class ValidateInvoiceWorkflow {
  async run() {
  }
}
`;
    const added = edited(empty, { kind: "insert", place: { first: "run" }, part });
    expect(added).toContain('import { transaction, Workflow } from "@repo/workflow";');
    expect(added).toContain('    await transaction("save", async () => {});\n');
    const filled = edited(added, {
      kind: "insert",
      place: { first: at(added, "save") },
      part: { kind: "step", name: "validate", does: "code" },
    });
    expect(filled).toContain(
      '    await transaction("save", async () => {\n      await this.validate();\n    });\n',
    );
  });

  it("adds a return in it, which leaves it and not the workflow", () => {
    const place = { first: at(BLOCK, "save") };
    const text = edited(BLOCK, { kind: "insert", place, part: { kind: "return" } });
    const [block] = outlineOf(text);
    expect(block?.kind === "transaction" && block.body[0]).toMatchObject({
      kind: "return",
      leavesTransaction: true,
    });
  });

  it("numbers the name of a second one, and renames one", () => {
    const place = { after: at(BLOCK, "save") };
    expect(freeNamed(PATH, BLOCK, place, part)).toEqual({ kind: "transaction", key: "save2" });
    expect(edited(BLOCK, { kind: "rename", at: at(BLOCK, "save"), name: "close" })).toContain(
      'await transaction("close", async () => {',
    );
  });

  const refusedIn = (text: string, place: number, added: NewPart) => {
    const result = editWorkflow(PATH, text, {
      kind: "insert",
      place: { first: place },
      part: added,
    });
    return "refused" in result ? result.refused : undefined;
  };

  it.each([
    [{ kind: "sleep", key: "later", duration: "1h" }, /cannot pause/],
    [
      { kind: "wait", key: "paid", event: { local: "paidEvent", from: "#src/paid.event" } },
      /cannot wait for an event/,
    ],
    [{ kind: "launch", workflow: "remind" }, /launches no workflow/],
    [{ kind: "transaction", key: "inner" }, /holds no other/],
  ] satisfies [NewPart, RegExp][])("does not add %o in one, nor in a group in it", (added, why) => {
    expect(refusedIn(BLOCK, at(BLOCK, "save"), added)).toMatch(why);
    const deep = file(`    await transaction("save", async () => {
      await group("both", async () => {});
    });`);
    const [block] = outlineOf(deep);
    const group = block?.kind === "transaction" ? block.body[0]?.at.from : undefined;
    expect(refusedIn(deep, group as number, added)).toMatch(why);
    // After it, it goes.
    expect(
      editWorkflow(PATH, BLOCK, {
        kind: "insert",
        place: { after: at(BLOCK, "save") },
        part: added,
      }),
    ).toHaveProperty("changes");
  });
});

describe("the versions of a workflow with a transaction", () => {
  const compare = (before: string, after: string) =>
    compareVersions(
      read(file(before)).elements[0] as IndexedWorkflow,
      read(file(after)).elements[0] as IndexedWorkflow,
    );
  const STEP = "    await this.validate(input.invoice_id);";
  const wrapped = (primitive: string) => `    await ${primitive}("save", async () => {
  ${STEP}
    });`;

  it("makes a version when steps are put in one, or a group becomes one", () => {
    expect(compare(STEP, wrapped("transaction")).breaking).toBe(true);
    expect(compare(wrapped("group"), wrapped("transaction"))).toMatchObject({
      breaking: true,
      reasons: [{ message: "save is now a transaction" }],
    });
    expect(compare(wrapped("transaction"), wrapped("group"))).toMatchObject({
      breaking: true,
      reasons: [{ message: "save is now a group" }],
    });
  });

  it("makes none when one is added at the end", () => {
    const end = `    await transaction("close", async () => {\n      await this.closeSite(input.site_id);\n    });`;
    expect(compare(STEP, `${STEP}\n${end}`)).toEqual({ breaking: false, reasons: [] });
  });

  it("makes none either when the step added at the end has one that undoes it", () => {
    const withUndo = (body: string) =>
      read(
        file(body).replace(
          "@Step({ transactional: true })\n  async closeSite",
          '@Step({ transactional: true, undo: "validate" })\n  async closeSite',
        ),
      ).elements[0] as IndexedWorkflow;
    const end = "    await this.closeSite(input.site_id);";
    expect(compareVersions(withUndo(STEP), withUndo(`${STEP}\n${end}`))).toEqual({
      breaking: false,
      reasons: [],
    });
  });
});

describe("a parameter of run changed in a transaction block", () => {
  const changed = (parameters: string, body: string) => {
    const text = file(`    await transaction("save", async () => {
      ${body}
    });`).replace(
      "run(input: { invoice_id: string; site_id: string })",
      () => `run(${parameters})`,
    );
    return read(text)
      .problems.filter(({ code }) => code === "assigned-in-transaction")
      .map(({ at }) => text.slice(at?.from, at?.to));
  };

  it("is warned about, destructured or not", () => {
    expect(changed("{ ids }: { ids: string[] }", "ids.push(input.invoice_id);")).toEqual([
      "ids.push(input.invoice_id)",
    ]);
    expect(changed("input: { lines: string[] }", "input.lines.sort();")).toEqual([
      "input.lines.sort()",
    ]);
  });
});
