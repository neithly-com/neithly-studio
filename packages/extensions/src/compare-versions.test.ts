import { describe, expect, it } from "vitest";

import { compareVersions } from "./compare-versions";

describe("a version against the one before it", () => {
  const event = (fields: string) => ({
    "src/paid.event.ts": `export default event("Paid", { ${fields} });`,
  });
  const workflow = (...steps: string[]) => ({
    "src/thank.workflow.ts": `export default workflow("Thank", { on: paid }, async ({ step }) => { ${steps
      .map((step) => `await step(${step}, () => 1);`)
      .join(" ")} });`,
  });

  it("refuses an event that changes, and lets it gain an optional field", () => {
    const before = event("orderId: z.string()");
    expect(compareVersions(before, event("orderId: z.number()")).problems).toEqual([
      expect.stringMatching(/^src\/paid\.event\.ts: it changes orderId since the version before/),
    ]);
    const more = event("orderId: z.string(), note: z.string().optional()");
    expect(compareVersions(before, more)).toEqual({ problems: [], notices: [] });
    expect(compareVersions(before, {})).toEqual({ problems: [], notices: [] });
  });

  it("gives the key to keep when another step came in the place of one", () => {
    const { problems, notices } = compareVersions(
      workflow(`"Count"`, `"Send"`, `"End"`),
      workflow(`"Count"`, `"Email it"`, `"End"`),
    );
    expect(problems).toEqual([]);
    expect(notices).toEqual([
      `src/thank.workflow.ts: the step send is now email-it. If only its text changed, keep its key: step("Email it", …, { key: "send" })`,
    ]);
  });

  it("says nothing of a step that kept its key, was added or was removed", () => {
    const before = workflow(`"Send"`, `"End"`);
    const renamed = {
      "src/thank.workflow.ts": before["src/thank.workflow.ts"].replace(
        `"Send", () => 1`,
        `"Email it", () => 1, { key: "send" }`,
      ),
    };
    for (const after of [renamed, workflow(`"New"`, `"Send"`, `"End"`), workflow(`"End"`)]) {
      expect(compareVersions(before, after).notices).toEqual([]);
    }
  });

  it("says a workflow whose file is gone starts anew under another name", () => {
    const { "src/thank.workflow.ts": text } = workflow(`"Send"`);
    const { notices } = compareVersions(
      { "src/thank.workflow.ts": text },
      { "src/say-thanks.workflow.ts": text },
    );
    expect(notices).toEqual([expect.stringMatching(/^src\/thank\.workflow\.ts: it is gone/)]);
  });
});
