import { describe, expect, it } from "vitest";

import type { WorkflowContext } from "../context";
import { WorkflowError } from "../errors";
import { FaultPlan } from "../faults";
import {
  emit,
  launch,
  rollback,
  sleep,
  Step,
  step,
  stepAwareDb,
  transaction,
  waitFor,
} from "../steps";
import { TestTools } from "../test-tools";
import { recordEffect, testEvent, testWorkflow } from "../testing/fixtures";
import { useHarness } from "../testing/harness";

// A transaction block: the steps it holds write together, or not at all.

const t = useHarness();
const db = stepAwareDb(t.db);

const paid = testEvent("invoice.paid");

/** A workflow whose code is `run`, as a Nest module calls it: with no `ctx`. */
const workflowOf = (slug: string, run: (ctx: WorkflowContext) => Promise<unknown>) =>
  testWorkflow(slug, run);

const names = async (...all: string[]) =>
  (await Promise.all(all.map((name) => t.effectsOf(name)))).map((rows) => rows.length);

const write = (name: string) =>
  step(name, async () => {
    await recordEffect(db, name);
    return name;
  });

const failing = (name: string, error: Error) =>
  step(name, async () => {
    await recordEffect(db, name);
    throw error;
  });

const statuses = async (runId: string) =>
  Object.fromEntries((await t.stepsOf(runId)).map((row) => [row.stepKey, row.status]));

describe("a transaction block in a run", () => {
  it("commits its steps and its emissions together, and a replay writes nothing again", async () => {
    let outside: string | undefined;
    const workflow = workflowOf("block", async () => {
      const given = await transaction("validate", async () => {
        outside = await write("invoice");
        await emit(paid, { id: 1 });
        return write("site");
      });
      await sleep("1ms");
      return [given, outside];
    });
    const engine = await t.engine({ workflows: [workflow], events: [paid], roles: false });
    const runId = await engine.trigger(workflow.slug, {});

    expect(await engine.execute(runId)).toBe("suspended");
    outside = undefined;
    await t.waitUntilDue(runId);
    expect(await engine.execute(runId)).toBe("completed");

    expect((await t.runOf(runId)).output).toEqual(["site", "invoice"]);
    expect(await names("invoice", "site")).toEqual([1, 1]);
    expect(await t.occurrencesOf(paid.name)).toHaveLength(1);
    expect(await statuses(runId)).toEqual({
      validate: "completed",
      "validate.invoice": "completed",
      "validate.site": "completed",
      sleep: "completed",
    });
  });

  it("takes a step written as a method, already transactional, and what it is given", async () => {
    class Validate {
      async run() {
        return transaction("validate", async () => {
          const invoice = await this.invoice(7);
          return this.site(invoice);
        });
      }

      @Step({ transactional: true })
      async invoice(id: number) {
        await recordEffect(db, "invoice");
        return id;
      }

      @Step({ transactional: true })
      async site(id: number) {
        await recordEffect(db, "site");
        return id * 2;
      }
    }
    const workflow = workflowOf("block-methods", () => new Validate().run());
    const engine = await t.engine({ workflows: [workflow], roles: false });
    const runId = await engine.trigger(workflow.slug, {});

    expect(await engine.execute(runId)).toBe("completed");
    expect((await t.runOf(runId)).output).toBe(14);
    expect(await t.stepOf(runId, "validate.invoice")).toMatchObject({ input: 7, attempts: 1 });
  });

  it("keeps nothing when a step fails, says which, and a replay does not run it again", async () => {
    let bodies = 0;
    const workflow = workflowOf("block-fails", async () => {
      let refused: unknown;
      try {
        await transaction("validate", async () => {
          bodies += 1;
          await write("invoice");
          await emit(paid, { id: 1 });
          await failing("site", new WorkflowError(409, "Closed"));
        });
      } catch (error) {
        refused = error;
      }
      await sleep("1ms");
      return refused instanceof WorkflowError && [refused.status, refused.message];
    });
    const engine = await t.engine({ workflows: [workflow], events: [paid], roles: false });
    const runId = await engine.trigger(workflow.slug, {});

    expect(await engine.execute(runId)).toBe("suspended");
    await t.waitUntilDue(runId);
    expect(await engine.execute(runId)).toBe("completed");

    expect((await t.runOf(runId)).output).toEqual([409, "Closed"]);
    expect(bodies).toBe(1);
    expect(await names("invoice", "site")).toEqual([0, 0]);
    expect(await t.occurrencesOf(paid.name)).toHaveLength(0);
    expect(await statuses(runId)).toEqual({
      validate: "failed",
      "validate.site": "failed",
      sleep: "completed",
    });
  });

  it("goes on after a failure caught in the block, whose step alone is undone", async () => {
    const workflow = workflowOf("block-catches", async () => {
      const said = await transaction("validate", async () => {
        await write("invoice");
        try {
          // A statement Postgres refuses: without a savepoint, it would refuse the next ones too.
          await step("broken", async () => {
            await recordEffect(db, "broken");
            await db.execute("select 1 / 0");
          });
        } catch {
          return write("instead");
        }
        return "not reached";
      });
      await sleep("1ms");
      return said;
    });
    const engine = await t.engine({ workflows: [workflow], roles: false });
    const runId = await engine.trigger(workflow.slug, {});

    expect(await engine.execute(runId)).toBe("suspended");
    await t.waitUntilDue(runId);
    expect(await engine.execute(runId)).toBe("completed");

    expect((await t.runOf(runId)).output).toBe("instead");
    expect(await names("invoice", "broken", "instead")).toEqual([1, 0, 1]);
    expect(await statuses(runId)).toMatchObject({
      "validate.broken": "failed",
      "validate.instead": "completed",
    });
  });

  it("goes on with the value of a skipped step, tried once whatever its attempts", async () => {
    let tries = 0;
    const workflow = workflowOf("block-skips", async () =>
      transaction("validate", async () => {
        await write("invoice");
        return step(
          "optional",
          async () => {
            tries += 1;
            await recordEffect(db, "optional");
            throw new Error("No");
          },
          { attempts: 3, onFailure: { action: "skip", value: "without" } },
        );
      }),
    );
    const engine = await t.engine({ workflows: [workflow], roles: false });
    const runId = await engine.trigger(workflow.slug, {});

    expect(await engine.execute(runId)).toBe("completed");
    expect((await t.runOf(runId)).output).toBe("without");
    expect(tries).toBe(1);
    expect(await names("invoice", "optional")).toEqual([1, 0]);
    expect((await t.stepOf(runId, "validate.optional")).status).toBe("skipped");
  });

  it("undoes the steps of a block that committed, not those of one that failed", async () => {
    const undone: string[] = [];
    class Undoing {
      async run() {
        await transaction("kept", () => this.write("kept"));
        await transaction("lost", async () => {
          await this.write("lost");
          throw new Error("No");
        });
      }

      @Step({ undo: "unwrite" })
      async write(name: string) {
        return name;
      }

      async unwrite(name: string) {
        undone.push(name);
      }
    }
    const workflow = {
      ...workflowOf("block-undo", () => new Undoing().run()),
      rollbackOnFailure: true,
    };
    const engine = await t.engine({ workflows: [workflow], roles: false });
    const runId = await engine.trigger(workflow.slug, {});

    expect(await engine.execute(runId)).toBe("failed");
    expect(undone).toEqual(["kept"]);
    await expect(engine.runSync(workflow, {})).rejects.toThrow("No");
    expect(undone).toEqual(["kept", "kept"]);
  });
});

describe("a transaction block cut before its end", () => {
  it.each([
    ["in a step", { point: "before-checkpoint", stepKey: "validate.site" }],
    ["at its commit", { point: "before-commit", stepKey: "validate" }],
    ["after its commit", { point: "after-checkpoint", stepKey: "validate" }],
  ] as const)("%s, is applied once", async (_where, fault) => {
    const workflow = workflowOf("block-cut", () =>
      transaction("validate", async () => {
        await write("invoice");
        await emit(paid, { id: 1 });
        return write("site");
      }),
    );
    const engine = await t.engine({
      workflows: [workflow],
      events: [paid],
      roles: false,
      faults: new FaultPlan(fault),
    });
    const runId = await engine.trigger(workflow.slug, {});

    expect(await engine.execute(runId)).toBe("crashed");
    const kept = fault.point === "after-checkpoint" ? 1 : 0;
    expect(await names("invoice", "site")).toEqual([kept, kept]);
    await t.waitUntilLeaseExpires(runId);
    expect(await engine.execute(runId)).toBe("completed");

    expect((await t.runOf(runId)).output).toBe("site");
    expect(await names("invoice", "site")).toEqual([1, 1]);
    expect(await t.occurrencesOf(paid.name)).toHaveLength(1);
  });

  it("keeps its lease for longer than one lease, even started again after a cut", async () => {
    const gate = t.gate();
    const workflow = workflowOf("block-long", () =>
      transaction("validate", async () => {
        await write("invoice");
        return step("long", async () => {
          await gate.hold();
          return "held";
        });
      }),
    );
    const engine = await t.engine({
      workflows: [workflow],
      roles: false,
      faults: new FaultPlan({ point: "before-checkpoint", stepKey: "validate.invoice" }),
    });
    const runId = await engine.trigger(workflow.slug, {});
    expect(await engine.execute(runId)).toBe("crashed");
    await t.waitUntilLeaseExpires(runId);

    const execution = engine.execute(runId);
    await gate.reached;
    // Two leases: a heartbeat that waits for the block would have lost it.
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    gate.release();
    expect(await execution).toBe("completed");
  });
});

describe("what a transaction block refuses", () => {
  const other = testWorkflow("other", async () => null);
  it.each([
    ["sleep", () => sleep("1ms")],
    ["waitFor", () => waitFor(paid, { timeout: "1s" })],
    ["launch", () => launch("other", {})],
    ["rollback", () => rollback()],
    ["transaction", () => transaction("inner", async () => undefined)],
  ] as const)("%s() fails the run, caught or not, and nothing is kept", async (name, misuse) => {
    const workflow = workflowOf(`block-refuses-${name.toLowerCase()}`, () =>
      transaction("validate", async () => {
        await write("invoice");
        try {
          await misuse();
        } catch {
          // Caught: the run fails all the same.
        }
      }),
    );
    const engine = await t.engine({ workflows: [workflow, other], events: [paid], roles: false });
    const runId = await engine.trigger(workflow.slug, {});

    expect(await engine.execute(runId)).toBe("failed");
    const said = `${name}() cannot be called in the transaction validate: move it out of the block`;
    expect((await t.runOf(runId)).error).toMatchObject({ message: said });
    await expect(engine.runSync(workflow, {})).rejects.toThrow(said);
    expect(await names("invoice")).toEqual([0]);
  });

  it("refuses a step started beside it without being awaited", async () => {
    const workflow = workflowOf("block-beside", async () => {
      const block = transaction("validate", async () => {
        await write("invoice");
        await new Promise((resolve) => setTimeout(resolve, 200));
      });
      block.catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 100));
      await write("beside");
      await block;
    });
    const engine = await t.engine({ workflows: [workflow], roles: false });
    const runId = await engine.trigger(workflow.slug, {});

    expect(await engine.execute(runId)).toBe("failed");
    expect((await t.runOf(runId)).error).toMatchObject({
      message: "beside started while the transaction validate ran: await each step, one at a time",
    });
    await expect(engine.runSync(workflow, {})).rejects.toThrow("started while the transaction");
    expect(await names("beside")).toEqual([0]);
  });
});

describe("a step a transaction block does not await", () => {
  const slow = (name: string) =>
    step(name, async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      await recordEffect(db, name);
    });

  it.each<[string, () => Promise<unknown>, string]>([
    ["ended", async () => undefined, "ended while a step in it ran"],
    [
      "failed",
      async () => {
        throw new Error("No");
      },
      "ended while a step in it ran",
    ],
    ["ran another", () => write("second"), "started while the step validate.first ran"],
  ])("fails the run when the block %s, and writes nothing", async (name, then, said) => {
    const workflow = workflowOf(`block-left-${name.replace(" ", "-")}`, () =>
      transaction("validate", async () => {
        slow("first").catch(() => undefined);
        await then();
      }),
    );
    const engine = await t.engine({ workflows: [workflow], roles: false });
    const runId = await engine.trigger(workflow.slug, {});

    expect(await engine.execute(runId)).toBe("failed");
    expect((await t.runOf(runId)).error).toMatchObject({ message: expect.stringContaining(said) });
    // The block is over in the journal too.
    expect(await statuses(runId)).toEqual({ validate: "failed" });
    await expect(engine.runSync(workflow, {})).rejects.toThrow(said);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await names("first", "second")).toEqual([0, 0]);
  });

  it("counts an emission as a step", async () => {
    const workflow = workflowOf("block-left-emission", () =>
      transaction("validate", async () => {
        emit(paid, { id: 1 }).catch(() => undefined);
      }),
    );
    const engine = await t.engine({ workflows: [workflow], events: [paid], roles: false });
    const runId = await engine.trigger(workflow.slug, {});

    expect(await engine.execute(runId)).toBe("failed");
    await expect(engine.runSync(workflow, {})).rejects.toThrow("ended while a step in it ran");
    expect(await t.occurrencesOf(paid.name)).toHaveLength(0);
  });

  it.each([
    ["a step", () => write("beside"), "the transaction validate ran"],
    ["a pause", () => sleep("1ms"), "a request cannot wait"],
  ] as const)("refuses %s started at the same time as the block", async (_what, beside, said) => {
    const workflow = workflowOf("block-together", (): Promise<unknown> =>
      Promise.all<unknown>([transaction("validate", () => write("invoice")), beside()]),
    );
    const engine = await t.engine({ workflows: [workflow], roles: false });
    const runId = await engine.trigger(workflow.slug, {});

    expect(await engine.execute(runId)).toBe("failed");
    await expect(engine.runSync(workflow, {})).rejects.toThrow(said);
    expect(await names("beside")).toEqual([0]);
  });
});

describe("a retry of a run with a transaction block", () => {
  it("does the block that failed again as a whole", async () => {
    let closed = true;
    const workflow = workflowOf("block-retry", () =>
      transaction("validate", async () => {
        await write("invoice");
        return closed ? failing("site", new Error("Closed")) : write("site");
      }),
    );
    const engine = await t.engine({ workflows: [workflow], roles: false });
    const runId = await engine.trigger(workflow.slug, {});
    expect(await engine.execute(runId)).toBe("failed");

    closed = false;
    await engine.actions.retry(runId);
    expect(await engine.execute(runId)).toBe("completed");
    expect(await names("invoice", "site")).toEqual([1, 1]);
  });

  it("leaves as it is a failure caught in a block that committed", async () => {
    let refuse = true;
    const workflow = workflowOf("block-retry-after", async () => {
      await transaction("validate", async () => {
        await write("invoice");
        await failing("optional", new Error("No")).catch(() => undefined);
      });
      return refuse ? failing("after", new Error("Later")) : write("after");
    });
    const engine = await t.engine({ workflows: [workflow], roles: false });
    const runId = await engine.trigger(workflow.slug, {});
    expect(await engine.execute(runId)).toBe("failed");

    refuse = false;
    // What the failed step wrote before it threw, out of any transaction.
    const before = await t.effectsOf("after");
    await engine.actions.retry(runId);
    expect(await engine.execute(runId)).toBe("completed");
    expect(await names("invoice", "optional")).toEqual([1, 0]);
    expect(await t.effectsOf("after")).toHaveLength(before.length + 1);
    expect((await t.stepOf(runId, "validate.optional")).status).toBe("failed");
  });

  it("does again a step whose key only starts as that of another", async () => {
    let refuse = true;
    const workflow = workflowOf("retry-dotted", async () => {
      await write("import");
      return refuse ? failing("import.rows", new Error("Later")) : write("import.rows");
    });
    const engine = await t.engine({ workflows: [workflow], roles: false });
    const runId = await engine.trigger(workflow.slug, {});
    expect(await engine.execute(runId)).toBe("failed");

    refuse = false;
    await engine.actions.retry(runId);
    expect(await engine.execute(runId)).toBe("completed");
  });
});

describe("a transaction block in test mode", () => {
  it("stops before the block for a breakpoint on a step in it, then goes through", async () => {
    const tools = new TestTools();
    const workflow = workflowOf("block-break", () =>
      transaction("validate", async () => {
        await write("invoice");
        return write("site");
      }),
    );
    tools.setBreakpoints([
      { workflow: workflow.slug, step: "validate.invoice" },
      { workflow: workflow.slug, step: "validate.site" },
    ]);
    const engine = await t.engine({ workflows: [workflow], testTools: tools });
    const runId = await engine.trigger(workflow.slug, {});

    await t.waitForRun(runId, "paused");
    expect(await statuses(runId)).toEqual({ validate: "pending" });
    expect(await names("invoice")).toEqual([0]);
    expect(await engine.test!.resume(runId)).toBe(true);
    await t.waitForRun(runId, "completed");
    expect(await names("invoice", "site")).toEqual([1, 1]);
  });
});

describe("a transaction block in a request", () => {
  it("commits its writes and its emissions together, or none", async () => {
    const workflow = testWorkflow("block-request", async (_ctx, input) =>
      transaction("validate", async () => {
        await write("invoice");
        await emit(paid, { id: 1 });
        if (input === "fail") await failing("site", new WorkflowError(409, "Closed"));
        return write("site");
      }),
    );
    const engine = await t.engine({ workflows: [workflow], events: [paid], roles: false });

    await expect(engine.runSync(workflow, "fail")).rejects.toThrow("Closed");
    expect(await names("invoice", "site")).toEqual([0, 0]);
    expect(await t.occurrencesOf(paid.name)).toHaveLength(0);

    expect(await engine.runSync(workflow, "go")).toBe("site");
    expect(await names("invoice", "site")).toEqual([1, 1]);
    expect(await t.occurrencesOf(paid.name)).toHaveLength(1);
  });

  it("goes on after a statement Postgres refused, caught in the block", async () => {
    const workflow = workflowOf("block-request-catches", () =>
      transaction("validate", async () => {
        await write("invoice");
        try {
          await step("broken", async () => db.execute("select 1 / 0"));
        } catch {
          return write("instead");
        }
        return "not reached";
      }),
    );
    const engine = await t.engine({ workflows: [workflow], roles: false });

    expect(await engine.runSync(workflow, {})).toBe("instead");
    expect(await names("invoice", "instead")).toEqual([1, 1]);
  });
});
