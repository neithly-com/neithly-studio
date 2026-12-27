import { describe, expect, it } from "vitest";

import { testEvent, testWorkflow } from "../testing/fixtures";
import { useHarness, waitUntil } from "../testing/harness";

const t = useHarness();

const ping = testEvent("ping");

/** Three steps that count how many times they ran, by key. */
function counted(slug: string) {
  const ran: string[] = [];
  const workflow = testWorkflow(slug, async (ctx) => {
    const order = await ctx.step(
      "first",
      async () => {
        ran.push("first");
        return 1;
      },
      { input: () => ({ order: 7 }) },
    );
    await ctx.step("label", async () => {
      ran.push("label");
      return order + 1;
    });
    return ctx.step("last", async () => {
      ran.push("last");
      return "done";
    });
  });
  return { ran, workflow };
}

describe("the test mode of an engine", () => {
  it("is not in an engine made without the tools", async () => {
    const { workflow } = counted("production");
    const engine = await t.engine({ workflows: [workflow] });
    expect(engine.test).toBeUndefined();
    const runId = await engine.trigger(workflow.slug, {});
    await t.waitForRun(runId, "completed");
  });
});

describe("« Avancer le temps »", () => {
  it("ends a sleep of an hour now", async () => {
    const workflow = testWorkflow("nap", async (ctx) => {
      await ctx.sleep("cool_down", "1h");
      return "woke";
    });
    const engine = await t.engine({ workflows: [workflow], testMode: true });
    const runId = await engine.trigger(workflow.slug, {});
    await t.waitForRun(runId, "sleeping");

    expect(await engine.test!.advance(runId)).toBe(true);
    const run = await t.waitForRun(runId, "completed");
    expect(run.output).toBe("woke");
    const step = await t.stepOf(runId, "cool_down");
    expect(step.status).toBe("completed");
    // The time it was to wake stays, for the console to say it was cut short.
    expect(step.plannedWakeAt!.getTime() - step.startedAt!.getTime()).toBeGreaterThan(3_500_000);
  });

  it("ends a wait as it times out", async () => {
    const workflow = testWorkflow("delivery", (ctx) =>
      ctx.waitFor("delivered", "ping", { timeout: "7d" }),
    );
    const engine = await t.engine({
      workflows: [workflow],
      events: [ping],
      testMode: true,
    });
    const runId = await engine.trigger(workflow.slug, {});
    await t.waitForRun(runId, "waiting");

    expect(await engine.test!.advance(runId)).toBe(true);
    const run = await t.waitForRun(runId, "completed");
    expect(run.output).toBeNull();
  });

  it("does nothing to a run that does not sleep nor wait", async () => {
    const { workflow } = counted("busy");
    const engine = await t.engine({ workflows: [workflow], testMode: true });
    const runId = await engine.trigger(workflow.slug, {});
    await t.waitForRun(runId, "completed");

    expect(await engine.test!.advance(runId)).toBe(false);
  });
});

describe("the runs an engine owns", () => {
  it("are those of its workflows, at a version it has the code for", async () => {
    const { workflow } = counted("mine");
    const theirs = counted("theirs");
    const engine = await t.engine({ workflows: [workflow], testMode: true });
    const other = await t.engine({ workflows: [theirs.workflow], roles: false });
    const mine = await engine.trigger(workflow.slug, {});
    const notMine = await other.trigger(theirs.workflow.slug, {});

    expect(await engine.owns(mine)).toBe(true);
    expect(await engine.owns(notMine)).toBe(false);
    expect(await engine.owns("0198f0b2-0000-7000-8000-000000000999")).toBe(false);
  });
});
