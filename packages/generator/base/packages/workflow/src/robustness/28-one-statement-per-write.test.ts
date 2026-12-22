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

    const statements: string[] = [];
    const query = Client.prototype.query;
    const spy = vi.spyOn(Client.prototype, "query").mockImplementation(function (
      this: Client,
      ...args: unknown[]
    ) {
      const [first] = args;
      statements.push(
        typeof first === "string" ? first : ((first as { text?: string }).text ?? ""),
      );
      return (query as (...rest: unknown[]) => unknown).apply(this, args);
    } as never);
    try {
      expect(await engine.execute(runId)).toBe("completed");
    } finally {
      spy.mockRestore();
    }

    const stepWrites = statements.filter((text) => text.includes('into "wf"."steps"'));
    // Two writes per step, each one statement that holds the lease and locks the run.
    expect(stepWrites).toHaveLength(6);
    for (const text of stepWrites) {
      expect(text).toContain("for no key update");
    }
    // No transaction around them: the transactions left are those of the claim and of the end.
    expect(statements.filter((text) => text === "begin").length).toBeLessThanOrEqual(2);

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
