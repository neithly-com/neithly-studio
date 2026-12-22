import { Client } from "pg";
import { describe, expect, it, vi } from "vitest";

import { testWorkflow } from "../testing/fixtures";
import { useHarness } from "../testing/harness";

const t = useHarness();

// The write that starts a step and the one that records it hold the lease and write in a single
// statement each (`Store.writeStepHeld`), not in a transaction of four: it is what keeps the cost
// of a step at two round trips. A test of the count, so that a change that gives the round trips
// back is seen.
describe("the writes of a step", () => {
  it("cost one statement each, and leave the journal as before", async () => {
    const workflow = testWorkflow("three-steps", async (ctx) => {
      await ctx.step("a", async () => 1);
      await ctx.step("b", async () => 2);
      return ctx.step("c", async () => 3);
    });
    const engine = await t.engine({ workflows: [workflow], roles: false });
    const runId = await engine.trigger(workflow.slug, {});

    // Without an implementation, the spy calls through to the driver.
    const spy = vi.spyOn(Client.prototype, "query");
    let statements: string[] = [];
    try {
      expect(await engine.execute(runId)).toBe("completed");
      // Before the restore, which forgets the calls.
      statements = spy.mock.calls.map(([first]) =>
        typeof first === "string" ? first : ((first as { text?: string }).text ?? ""),
      );
    } finally {
      spy.mockRestore();
    }

    const stepWrites = statements.filter((text) => text.includes('into "wf"."steps"'));
    // Two writes per step, each one statement that holds the lease and locks the run.
    expect(stepWrites).toHaveLength(6);
    for (const text of stepWrites) {
      expect(text).toContain("for no key update");
    }
    // No transaction around them: nothing begins between the first write and the last.
    const first = statements.indexOf(stepWrites[0] ?? "");
    const last = statements.lastIndexOf(stepWrites.at(-1) ?? "");
    expect(statements.slice(first, last).filter((text) => text === "begin")).toEqual([]);

    const steps = await t.stepsOf(runId);
    expect(steps.map((step) => [step.stepKey, step.status, step.attempts, step.output])).toEqual([
      ["a", "completed", 1, 1],
      ["b", "completed", 1, 2],
      ["c", "completed", 1, 3],
    ]);
    for (const step of steps) {
      expect(step.startedAt).not.toBeNull();
      expect(step.finishedAt).not.toBeNull();
    }
  });
});
