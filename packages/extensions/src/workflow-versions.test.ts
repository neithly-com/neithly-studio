import { describe, expect, it } from "vitest";

import { expectLinear } from "./testing";
import { filesOfWorkflow, keptCode, keptFolder, sameRun } from "./workflow-versions";

const FILE = "src/thank-customer.workflow.ts";
const HANDLER = `async ({ input, step, sleep }) => {
  const rows = pick(input.items);
  if (rows.length > 0) await step("Send the receipt", () => sendReceipt(input.orderId), { attempts: 3 });
  await sleep("7d");
  await step("Ask for a review", () => ask(input.orderId));
}`;
const FILES: Record<string, string> = {
  [FILE]: `import { workflow } from "@neithly-com/sdk";

import paid from "./events/paid.event";
import { sendReceipt } from "./mail/receipt";
import { pick } from "./pick";

const ask = (id: string) => sendReceipt(id);

export default workflow("Thank the customer", { on: paid }, ${HANDLER});
`,
  "src/events/paid.event.ts": `export default event("Paid", { orderId: z.string() });\n`,
  "src/mail/receipt.ts": `import { orders } from "../orders.table";\nimport { layout } from "./layout";\nexport const sendReceipt = (id: string) => layout(orders, id);\n`,
  "src/mail/layout.ts": `export const layout = (...all: unknown[]) => all;\n`,
  "src/orders.table.ts": `export const orders = table("orders", {});\n`,
  "src/pick.ts": `import { LIMIT } from "./limit";\nexport const pick = (all: string[]) => all.slice(0, LIMIT);\n`,
  "src/limit.ts": `export const LIMIT = 10;\n`,
};
const reader = (files: Record<string, string>) => (path: string) => files[path];
const changed = (path: string, from: string, to: string) => {
  expect(FILES[path]).toContain(from);
  return { ...FILES, [path]: FILES[path]!.replace(from, to) };
};
const goesOn = (after: Record<string, string>) => sameRun(FILE, reader(FILES), reader(after));

describe("the runs under way go on with the new code", () => {
  it.each([
    ["the text of the workflow", FILE, `"Thank the customer"`, `"Say thank you"`],
    ["what a step does", FILE, "() => sendReceipt(input.orderId)", "() => sendReceipt(input.id)"],
    ["how many times a step is tried", FILE, "attempts: 3", "attempts: 5"],
    [
      "the text of a step beside its key",
      FILE,
      `"Send the receipt", () => sendReceipt(input.orderId), {`,
      `"Email it", () => sendReceipt(input.orderId), { key: "send-the-receipt",`,
    ],
    [
      "what the workflow asks for",
      FILE,
      "{ input, step, sleep }",
      "{ input, step, sleep, settings }",
    ],
    ["a function that only steps use", FILE, "sendReceipt(id);", "sendReceipt(id.trim());"],
    ["a file that only steps use", "src/mail/layout.ts", "=> all", "=> all.length"],
    ["a comment and the layout", FILE, `await sleep("7d");`, `// A week.\n\n  await sleep('7d')`],
    [
      "a field more in the event",
      "src/events/paid.event.ts",
      "z.string()",
      "z.string(), note: z.string().optional()",
    ],
  ])("when only %s changed", (_, path, from, to) => {
    expect(goesOn(changed(path, from, to))).toBe(true);
  });

  it("when only the time of a schedule changed", () => {
    const at = (every: string) =>
      reader({ [FILE]: `export default workflow("Clean", { every: "${every}" }, () => 1);` });
    expect(sameRun(FILE, at("hour"), at("day at 8:00"))).toBe(true);
  });

  it("when its file changed folder", () => {
    const moved = "src/mail/thank-customer.workflow.ts";
    const { [FILE]: text, ...rest } = FILES;
    const after = {
      ...rest,
      [moved]: text!
        .replace("./events", "../events")
        .replace("./mail/receipt", "./receipt")
        .replace("./pick", "../pick"),
    };
    expect(sameRun(FILE, reader(FILES), reader(after), moved)).toBe(true);
  });
});

describe("the runs under way keep the old code", () => {
  it.each([
    ["the name of a step without its key", FILE, `"Send the receipt"`, `"Email the receipt"`],
    ["a step more", FILE, `await sleep`, `await step("Count", () => 1);\n  await sleep`],
    ["a step less", FILE, `await step("Ask for a review", () => ask(input.orderId));`, ""],
    ["a wait", FILE, `"7d"`, `"1d"`],
    ["a condition", FILE, "rows.length > 0", "rows.length > 1"],
    ["a file used around the steps", "src/pick.ts", "slice(0,", "slice(1,"],
    ["a file that one imports", "src/limit.ts", "10", "5"],
    ["the event that starts it", FILE, "./events/paid.event", "./events/refunded.event"],
  ])("when %s changed", (_, path, from, to) => {
    const after = changed(path, from, to);
    expect(goesOn({ ...after, "src/events/refunded.event.ts": "" })).toBe(false);
  });

  it("when a function of its file, used around the steps, changed", () => {
    const local = changed(FILE, "pick(input.items)", "ask(input.items)");
    const after = { ...local, [FILE]: local[FILE]!.replace("sendReceipt(id);", "[id];") };
    expect(sameRun(FILE, reader(local), reader(after))).toBe(false);
  });

  it.each([
    ["in a template", `const D = 1;`, "sleep(`${D}d`)", "1;", "7;"],
    ["spread", `const D = ["1d"];`, "sleep(...D)", `"1d"`, `"7d"`],
    ["declared after another", `const A = 1, D = "1d";`, "sleep(D)", `"1d"`, `"7d"`],
    ["declared by a pattern", `const [D] = ["1d"];`, "sleep(D)", `"1d"`, `"7d"`],
    ["set apart", `let D;\nD = "1d";`, "sleep(D)", `"1d"`, `"7d"`],
  ])("when a value of its file, %s, changed", (_, line, use, from, to) => {
    const file = `${line}\n${FILES[FILE]!.replace(`sleep("7d")`, use)}`;
    const after = { ...FILES, [FILE]: file.replace(from, to) };
    expect(
      sameRun(FILE, reader({ ...FILES, [FILE]: file }), reader({ ...FILES, [FILE]: file })),
    ).toBe(true);
    expect(sameRun(FILE, reader({ ...FILES, [FILE]: file }), reader(after))).toBe(false);
  });

  it.each([
    ["in a template", "./wait", "src/wait.ts", "sleep(`${D}d`)"],
    ["spread", "./wait", "src/wait.ts", "sleep(...D)"],
    ["written with the end of its output", "./wait.js", "src/wait.ts", "sleep(D)"],
    ["of a folder", "./wait", "src/wait/index.ts", "sleep(D)"],
    ["of a folder, with its slash", "./wait/", "src/wait/index.ts", "sleep(D)"],
    ["of its own folder", ".", "src/index.ts", "sleep(D)"],
    ["read from data", "./wait.json", "src/wait.json", "sleep(D)"],
  ])("when a value of another file, %s, changed", (_, source, path, use) => {
    const file = `import { D } from "${source}";\n${FILES[FILE]!.replace(`sleep("7d")`, use)}`;
    const at = (value: number) =>
      reader({ ...FILES, [FILE]: file, [path]: `export const D = ${value};\n` });
    expect(sameRun(FILE, at(1), at(1))).toBe(true);
    expect(sameRun(FILE, at(1), at(7))).toBe(false);
  });

  it("when a value named with an accent changed", () => {
    const file = `import { DÉLAI } from "./wait";\n${FILES[FILE]!.replace(`"7d"`, "DÉLAI")}`;
    const at = (value: number) =>
      reader({ ...FILES, [FILE]: file, "src/wait.ts": `export const DÉLAI = ${value};\n` });
    expect(sameRun(FILE, at(1), at(1))).toBe(true);
    expect(sameRun(FILE, at(1), at(7))).toBe(false);
  });

  it("when its steps are done by a function of another file, which changed", () => {
    const handed = changed(FILE, "pick(input.items)", "pick(step)");
    const after = { ...handed, "src/limit.ts": "export const LIMIT = 5;\n" };
    expect(sameRun(FILE, reader(handed), reader(after))).toBe(false);
  });

  it.each([
    ["for what it does", `import "./setup";`],
    ["as it runs", `const lazy = () => import("./setup");`],
  ])("when a file it imports %s changed", (_, line) => {
    const file = `${line}\n${FILES[FILE]}`;
    const before = { ...FILES, [FILE]: file, "src/setup.ts": "export default 1;\n" };
    const after = { ...before, "src/setup.ts": "export default 2;\n" };
    expect(sameRun(FILE, reader(before), reader({ ...before }))).toBe(true);
    expect(sameRun(FILE, reader(before), reader(after))).toBe(false);
  });

  it("when it can no longer be read, unless nothing of it changed", () => {
    const unread = changed(FILE, `"Send the receipt"`, "`Send ${1}`");
    expect(sameRun(FILE, reader(unread), reader(unread))).toBe(true);
    const after = { ...unread, "src/mail/layout.ts": "export const layout = 1;\n" };
    expect(sameRun(FILE, reader(unread), reader(after))).toBe(false);
    expect(goesOn(unread)).toBe(false);
  });
});

describe("the code kept for the runs under way", () => {
  it("is the workflow and what it imports, but its tables and its events", () => {
    expect(filesOfWorkflow(FILE, reader(FILES))).toEqual([
      "src/limit.ts",
      "src/mail/layout.ts",
      "src/mail/receipt.ts",
      "src/pick.ts",
      FILE,
    ]);
  });

  it("finds its own files beside it, and the tables and events of the package", () => {
    const kept = keptCode(FILE, keptFolder("thank-customer", 1), reader(FILES), (path) =>
      path === "src/events/paid.event.ts" ? "kept/paid.event.ts" : path,
    );
    const root = "kept/thank-customer.v1/src";
    expect(Object.keys(kept)).toHaveLength(5);
    expect(kept[`${root}/thank-customer.workflow.ts`]).toContain(`from "../../paid.event"`);
    expect(kept[`${root}/thank-customer.workflow.ts`]).toContain(`from "./mail/receipt"`);
    expect(kept[`${root}/mail/receipt.ts`]).toContain(`from "../../../../src/orders.table"`);
    expect(kept[`${root}/mail/receipt.ts`]).toContain(`from "./layout"`);
  });

  it("calls the service the extension brings, and never a copy of it", () => {
    const files: Record<string, string> = {
      [FILE]: `import payment from "./payment.service";\nimport { Cards } from "./cards.service";`,
      "src/payment.service.ts": `import { service } from "@neithly-com/sdk";\nexport default service("Payments", {});`,
      "src/cards.service.ts": "export class Cards {}",
    };
    expect(filesOfWorkflow(FILE, reader(files))).toEqual(["src/cards.service.ts", FILE]);
    const kept = keptCode(FILE, keptFolder("thank-customer", 1), reader(files), (path) => path);
    expect(kept["kept/thank-customer.v1/src/thank-customer.workflow.ts"]).toContain(
      `from "../../../src/payment.service"`,
    );
  });

  it("never reads a folder, which the project refuses to give as a file", () => {
    const files: Record<string, string> = { [FILE]: `import "./wait";`, "src/wait/index.ts": "" };
    const read = (path: string) => {
      if (path === "src/wait") throw new Error("src/wait is not a file");
      return files[path];
    };
    expect(filesOfWorkflow(FILE, read)).toEqual([FILE, "src/wait/index.ts"]);
  });

  it("follows a circle of imports once", () => {
    const files = { "a.workflow.ts": `import "./b";`, "b.ts": `import "./a.workflow";` };
    expect(filesOfWorkflow("a.workflow.ts", reader(files))).toEqual(["a.workflow.ts", "b.ts"]);
  });
});

describe("the files a workflow runs with", () => {
  const using = (head: string, body: string) => ({
    ...FILES,
    [FILE]: FILES[FILE]!.replace("const ask", `${head}\nconst ask`).replace(
      "const rows",
      `${body}\n  const rows`,
    ),
  });

  it("go on when one moves, and stop when two change places", () => {
    const two = (a: string, b: string, more: Record<string, string>) => ({
      ...using(
        `import { count as first } from "${a}";\nimport { count as last } from "${b}";`,
        "first(); last();",
      ),
      ...more,
    });
    const ONE = "export const count = () => 1;\n";
    const TWO = "export const count = () => 2;\n";
    const before = two("./one", "./two", { "src/one.ts": ONE, "src/two.ts": TWO });
    const moved = two("./a/one", "./two", { "src/a/one.ts": ONE, "src/two.ts": TWO });
    const swapped = two("./two", "./one", { "src/one.ts": ONE, "src/two.ts": TWO });
    expect(sameRun(FILE, reader(before), reader(moved))).toBe(true);
    expect(sameRun(FILE, reader(before), reader(swapped))).toBe(false);
  });

  it("are read once each, however many names come from them and however long their chain", () => {
    const filesOf = (count: number, length = count * 4) => {
      const names = Array.from({ length: count }, (_, index) => `n${index}`);
      const chain = Array.from({ length }, (_, index) => [
        `src/f${index}.ts`,
        `import "./f${index + 1}";\n`,
      ]);
      return {
        ...using(`import { ${names.join(", ")} } from "./f0";`, `${names.join("(); ")}();`),
        ...Object.fromEntries(chain),
        [`src/f${length}.ts`]: `export const text = "${"a".repeat(count * 50)}";\n`,
      };
    };
    // Counted, since a time says as much of a busy machine: a chain followed again for each name asks
    // for its files that many times more.
    const readingsOf = (count: number) => {
      let readings = 0;
      const counted = (files: Record<string, string>) => (path: string) => {
        readings += 1;
        return files[path];
      };
      expect(sameRun(FILE, counted(filesOf(count)), counted(filesOf(count)))).toBe(true);
      return readings;
    };
    expect(readingsOf(200)).toBeLessThan(readingsOf(25) * 9);

    // Longer than the calls that may wait for each other: what is at its end still counts.
    const long = filesOf(1, 16_000);
    const changedAtItsEnd = { ...long, "src/f16000.ts": "const a = 1;\n" };
    expect(sameRun(FILE, reader(long), reader(changedAtItsEnd))).toBe(false);

    // What is done with what is read follows its size too. Small enough to stay under what
    // `expectLinear` looks at, unless it follows the square.
    expectLinear(1000, String, (count) => {
      const files = filesOf(Number(count));
      sameRun(FILE, reader(files), reader({ ...files }));
    });
    // A loaded runner takes ten times longer.
  }, 30_000);
});
