import { describe, expect, it } from "vitest";

import { indexProject } from "./project";

// What the preview of an extension draws of its workflows: the steps the reader understood, or
// nothing at all when it did not understand every statement.

const read = (run: string) => {
  const found = indexProject([
    {
      path: "packages/acme--stripe/src/thank-customer.workflow.ts",
      text: `import { workflow } from "@repo/extension-sdk";\n\nexport default workflow("Thank", { every: "day" }, ${run});\n`,
    },
  ]).elements.find((each) => each.kind === "extension-workflow");
  return found?.kind === "extension-workflow" ? found.drawn : "not an extension workflow";
};

describe("the steps of a workflow of an extension", () => {
  it("are the calls to the engine, in order", () => {
    expect(
      read(`async ({ step, sleep }) => {
  // a comment is not a step
  await step("Send the mail", () => send());
  await sleep("7d");
  await waitFor(paid, { timeout: "1d" });
  await emit(thanked, { ok: true });
}`),
    ).toEqual([
      { kind: "step", label: "Send the mail" },
      { kind: "sleep", duration: "7d" },
      { kind: "wait", event: "paid" },
      { kind: "emit", event: "thanked" },
    ]);
  });

  it("are none, and readable, for a function that does nothing", () => {
    expect(read("async () => {}")).toEqual([]);
  });

  it("are left unread when a statement is anything else", () => {
    expect(
      read(`async ({ step }) => {\n  const total = compute();\n  await step("A", () => total);\n}`),
    ).toBeUndefined();
    expect(
      read(`async ({ step }) => {\n  if (ready) await step("A", () => 1);\n}`),
    ).toBeUndefined();
    expect(read(`async ({ step }) => {\n  await other("A");\n}`)).toBeUndefined();
  });

  it("are left unread when a call lacks the text it needs", () => {
    expect(read(`async ({ step }) => {\n  await step(label(), () => 1);\n}`)).toBeUndefined();
    expect(read(`async ({ sleep }) => {\n  await sleep(delay);\n}`)).toBeUndefined();
  });

  it("are left unread for a function that is not a block or not written there", () => {
    expect(read("async () => undefined")).toBeUndefined();
    expect(read("runOfAnotherFile")).toBeUndefined();
  });
});

describe("a declaration of several names", () => {
  it("leaves the workflow unread, so that no value computed beside a step is passed over", () => {
    expect(
      read(
        `async ({ step }) => {\n  const total = compute(), receipt = await step("Send", () => 1);\n}`,
      ),
    ).toBeUndefined();
  });
});

describe("the steps of a workflow that keep what a step gave", () => {
  it("are read as the step", () => {
    expect(
      read(
        `async ({ step }) => {\n  const receipt = await step("Send", () => 1, { attempts: 3 });\n  await step("Ask", () => receipt);\n}`,
      ),
    ).toEqual([
      { kind: "step", label: "Send" },
      { kind: "step", label: "Ask" },
    ]);
  });

  it("leave the workflow named only when a result is destructured", () => {
    expect(
      read(`async ({ step }) => {
  const { id } = await step("Find", () => find());
  await step("Use", () => use(id));
}`),
    ).toBeUndefined();
  });
});
