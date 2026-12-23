import { describe, expect, it } from "vitest";
import { z } from "zod";

import { defineWorkflow } from "../registry";
import { testWorkflow } from "../testing/fixtures";
import { useHarness } from "../testing/harness";

const t = useHarness();

/** The workflow that is launched: a run started by hand only, with no event to start it. */
const shipping = testWorkflow("shipping", async (_ctx, input) => ({ shipped: input }));

describe("a workflow that launches another", () => {
  it("starts a run of it with the input given, and goes on without waiting for its end", async () => {
    const launcher = testWorkflow("launcher", async (ctx) => {
      await ctx.launch("shipping", { orderId: 7 });
      return "done";
    });
    const engine = await t.engine({ workflows: [launcher, shipping], events: [] });

    const runId = await engine.trigger(launcher.slug, {});

    expect((await t.waitForRun(runId, "completed")).output).toBe("done");
    const step = await t.stepOf(runId, "launch:shipping#0");
    expect(step.status).toBe("completed");
    // The run it started, with the input it was given.
    const started = (await t.allRuns()).find((run) => run.id !== runId);
    expect(started?.input).toEqual({ orderId: 7 });
    await t.waitForRun(started?.id ?? "", "completed");
  });

  it("starts the other run once, when the run that launches it is replayed", async () => {
    const gate = t.gate();
    const launcher = testWorkflow("launcher", async (ctx) => {
      await ctx.launch("shipping", { orderId: 7 });
      // A replay goes through the launch again before it reaches what follows.
      await ctx.step("gate", async () => {
        await gate.hold();
        return 1;
      });
      await ctx.sleep("pause", "1s");
      return "done";
    });
    const engine = await t.engine({ workflows: [launcher, shipping], events: [] });

    const runId = await engine.trigger(launcher.slug, {});
    await gate.reached;
    gate.release();

    expect((await t.waitForRun(runId, "completed")).output).toBe("done");
    // The run that launches, and the one it launched: no second one after the replay.
    expect(await t.allRuns()).toHaveLength(2);
  });

  it("fails the run that launches a workflow with an input it refuses, and starts nothing", async () => {
    const launcher = testWorkflow("launcher", async (ctx) => {
      await ctx.launch("strict", { orderId: "seven" });
    });
    const strict = defineWorkflow({
      slug: "strict",
      trigger: { type: "cron" },
      input: z.object({ orderId: z.number() }),
      run: async () => 1,
    });
    const engine = await t.engine({ workflows: [launcher, strict], events: [] });

    const runId = await engine.trigger(launcher.slug, {});

    expect((await t.waitForRun(runId, "failed")).status).toBe("failed");
    expect(await t.allRuns()).toHaveLength(1);
  });

  it("starts it from a workflow run in the request, once per call", async () => {
    const launcher = testWorkflow("launcher", async (ctx) => {
      await ctx.launch("shipping", { orderId: 1 });
      await ctx.launch("shipping", { orderId: 2 });
      return "done";
    });
    const engine = await t.engine({ workflows: [launcher, shipping], events: [] });

    expect(await engine.runSync(launcher, {})).toBe("done");

    // The request leaves no run of its own; the two it started are due, and the catch-up runs them.
    const inputs = (await t.allRuns()).map((run) => run.input);
    expect(inputs).toHaveLength(2);
    expect(inputs).toEqual(expect.arrayContaining([{ orderId: 1 }, { orderId: 2 }]));
  });

  it("is refused in a transactional step, and starts nothing", async () => {
    const launcher = testWorkflow("launcher", async (ctx) => {
      await ctx.step("write", async () => ctx.launch("shipping", { orderId: 7 }), {
        transactional: true,
      });
    });
    const engine = await t.engine({ workflows: [launcher, shipping], events: [] });

    const runId = await engine.trigger(launcher.slug, {});

    expect((await t.waitForRun(runId, "failed")).status).toBe("failed");
    expect(await t.allRuns()).toHaveLength(1);
  });

  it("is refused in a transactional step of a workflow run in the request", async () => {
    const launcher = testWorkflow("launcher", async (ctx) => {
      await ctx.step("write", async () => ctx.launch("shipping", { orderId: 7 }), {
        transactional: true,
      });
    });
    const engine = await t.engine({ workflows: [launcher, shipping], events: [] });

    await expect(engine.runSync(launcher, {})).rejects.toThrow("not for a transactional step");

    expect(await t.allRuns()).toHaveLength(0);
  });
});
