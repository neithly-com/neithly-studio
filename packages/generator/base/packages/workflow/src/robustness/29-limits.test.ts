import { describe, expect, it } from "vitest";
import { z } from "zod";

import { defineEvent, defineWorkflow } from "../registry";
import { step, transaction } from "../steps";
import { recordEffect } from "../testing/fixtures";
import { useHarness } from "../testing/harness";

const t = useHarness();

/** A loop whose condition stays true, which catches what its steps throw, as a retry would. */
const endless = (type: "cron" | "http", { inBlock = false, undone = [] as number[] } = {}) =>
  defineWorkflow({
    slug: "endless",
    trigger: { type },
    input: z.unknown(),
    maxSteps: 5,
    run: async (ctx) => {
      await ctx.step("first", () => Promise.resolve(1), {
        undo: async (undo) => {
          // Takes a while: the run must not be recorded as failed before it is over.
          await undo.step("undone", async () => {
            await new Promise((resolve) => setTimeout(resolve, 100));
            undone.push(1);
          });
        },
      });
      const loop = async () => {
        for (let turn = 0; ; turn += 1) {
          try {
            await step(`write[${turn}]`, () => recordEffect(ctx.db, "w"));
          } catch (error) {
            if (inBlock) throw error;
          }
        }
      };
      return inBlock ? transaction("all", loop) : loop();
    },
  });

const ping = defineEvent("ping", z.object({}));

/** Emits the event that starts it: without a limit, runs without end. */
const echo = (maxEventChain?: number) =>
  defineWorkflow({
    slug: "echo",
    trigger: { type: "event", event: ping.name },
    input: ping.schema,
    ...(maxEventChain !== undefined && { maxEventChain }),
    run: async (ctx) => {
      await ctx.step("again", () => ctx.emit(ping.name, {}), { attempts: 3 });
    },
  });

describe("the steps of one run", () => {
  it("fails a durable run at its limit, its loop and catch notwithstanding, and undoes (B)", async () => {
    const undone: number[] = [];
    const workflow = endless("cron", { undone });
    const engine = await t.engine({ workflows: [workflow], roles: false });
    const runId = await engine.trigger(workflow.slug, {});

    expect(await engine.execute(runId)).toBe("failed");

    expect((await t.runOf(runId)).error).toMatchObject({ name: "StepLimitReached" });
    // `first` and four turns.
    expect(await t.effectsOf("w")).toHaveLength(4);
    expect(undone).toEqual([1]);
  });

  it("fails a run in a request the same way (B)", async () => {
    const undone: number[] = [];
    const engine = await t.engine({ workflows: [], roles: false });

    await expect(engine.runSync(endless("http", { undone }), {})).rejects.toThrow(
      "Step limit reached (5)",
    );
    expect(await t.effectsOf("w")).toHaveLength(4);
    expect(undone).toEqual([1]);
  });

  it.each(["cron", "http"] as const)(
    "keeps nothing of the transaction block the limit is reached in (%s) (B)",
    async (type) => {
      const workflow = endless(type, { inBlock: true });
      const engine = await t.engine({
        workflows: type === "cron" ? [workflow] : [],
        roles: false,
      });
      if (type === "cron") {
        const runId = await engine.trigger(workflow.slug, {});
        expect(await engine.execute(runId)).toBe("failed");
        expect(await t.stepOf(runId, "all")).toMatchObject({ status: "failed" });
      } else {
        await expect(engine.runSync(workflow, {})).rejects.toThrow("Step limit reached");
      }
      expect(await t.effectsOf("w")).toHaveLength(0);
    },
  );
});

/** The same catch, in the block itself: it must neither spin nor let the block commit. */
const caughtInBlock = (type: "cron" | "http", retries: boolean) =>
  defineWorkflow({
    slug: "caught",
    trigger: { type },
    input: z.unknown(),
    maxSteps: 3,
    run: async (ctx) =>
      transaction("all", async () => {
        for (let turn = 0; ; turn += 1) {
          try {
            await step(`write[${turn}]`, () => recordEffect(ctx.db, "w"));
          } catch {
            if (!retries) return "swallowed";
          }
        }
      }),
  });

describe("a catch around the step past the limit, inside a transaction block", () => {
  it.each([
    ["cron", true],
    ["cron", false],
    ["http", true],
    ["http", false],
  ] as const)("never gets it (%s, retrying: %s) (B)", async (type, retries) => {
    const workflow = caughtInBlock(type, retries);
    const engine = await t.engine({ workflows: type === "cron" ? [workflow] : [], roles: false });

    if (type === "cron") {
      const runId = await engine.trigger(workflow.slug, {});
      expect(await engine.execute(runId)).toBe("failed");
      expect((await t.runOf(runId)).error).toMatchObject({ name: "StepLimitReached" });
    } else {
      await expect(engine.runSync(workflow, {})).rejects.toThrow("Step limit reached");
    }
    expect(await t.effectsOf("w")).toHaveLength(0);
  });
});

describe("a chain of events", () => {
  it.each([
    [3, 3],
    [undefined, 20],
  ])("stops at its limit, without retries (limit %s) (B)", async (limit, runs) => {
    const workflow = echo(limit);
    const engine = await t.engine({ workflows: [workflow], events: [ping], roles: false });
    await engine.emit(ping.name, {});

    for (;;) {
      await engine.dispatchOnce();
      const pending = (await t.allRuns()).filter((run) => run.status === "pending");
      if (pending.length === 0) break;
      for (const run of pending) await engine.execute(run.id);
    }

    const all = await t.allRuns();
    expect(all).toHaveLength(runs);
    const [failed, ...others] = all.filter((run) => run.status === "failed");
    expect(others).toEqual([]);
    expect(failed?.error).toMatchObject({
      name: "EventChainTooLong",
      message: expect.stringContaining("echo → echo"),
    });
    expect((await t.stepOf(failed!.id, "again")).attempts).toBe(1);
  });
});

/** Launches itself, or `partner`, which launches it back: without a limit, runs without end. */
const relaunching = (slug: string, partner = slug) =>
  defineWorkflow({
    slug,
    trigger: { type: "cron" },
    input: z.unknown(),
    maxEventChain: 3,
    run: async (ctx) => {
      await ctx.step("again", () => ctx.launch(partner, {}), { attempts: 3 });
    },
  });

describe("a chain of launches", () => {
  it.each([
    ["itself", [relaunching("ping")]],
    ["each other", [relaunching("ping", "pong"), relaunching("pong", "ping")]],
  ])("stops at the same limit, workflows launching %s (B)", async (_, workflows) => {
    const engine = await t.engine({ workflows, roles: false });
    await engine.trigger("ping", {});

    // Bounded, so that a chain nothing stops fails the test rather than hanging it.
    for (let turn = 0; turn < 8; turn += 1) {
      const pending = (await t.allRuns()).filter((run) => run.status === "pending");
      for (const run of pending) await engine.execute(run.id);
    }

    const all = await t.allRuns();
    // The one triggered, and three launched.
    expect(all).toHaveLength(4);
    const [failed, ...others] = all.filter((run) => run.status === "failed");
    expect(others).toEqual([]);
    expect(failed?.error).toMatchObject({
      name: "EventChainTooLong",
      message: expect.stringContaining("was not launched"),
    });
    expect((await t.stepOf(failed!.id, "again")).attempts).toBe(1);
  });
});

describe("a chain of both", () => {
  it("counts each emission and each launch as one link (B)", async () => {
    const listener = defineWorkflow({
      slug: "listener",
      trigger: { type: "event", event: ping.name },
      input: ping.schema,
      maxEventChain: 4,
      run: (ctx) => ctx.launch("emitter", {}),
    });
    const emitter = defineWorkflow({
      slug: "emitter",
      trigger: { type: "cron" },
      input: z.unknown(),
      maxEventChain: 4,
      run: (ctx) => ctx.emit(ping.name, {}),
    });
    const workflows = [listener, emitter];
    const engine = await t.engine({ workflows, events: [ping], roles: false });
    await engine.emit(ping.name, {});

    for (let turn = 0; turn < 10; turn += 1) {
      await engine.dispatchOnce();
      const pending = (await t.allRuns()).filter((run) => run.status === "pending");
      for (const run of pending) await engine.execute(run.id);
    }

    const all = await t.allRuns();
    expect(all).toHaveLength(4);
    expect(all.filter((run) => run.status === "failed")).toHaveLength(1);
  });
});
