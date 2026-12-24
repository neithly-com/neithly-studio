import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { WorkflowError } from "../errors";
import { defineWorkflow } from "../registry";
import { step, transaction } from "../steps";
import { Store } from "../store";
import { recordEffect } from "../testing/fixtures";
import { type Gate, useHarness } from "../testing/harness";

const t = useHarness();

/** Records one effect for the order it is given: a second run is a second invoice. */
const invoicing = (gate?: { hold(): Promise<void> }, fail?: () => boolean) =>
  defineWorkflow({
    slug: "invoice",
    trigger: { type: "http" },
    input: z.object({ order: z.string() }),
    run: async (ctx, { order }) => {
      await ctx.step("wait", () => gate?.hold() ?? Promise.resolve());
      await ctx.step("invoice", () => recordEffect(ctx.db, order));
      if (order === "refused") {
        throw new WorkflowError(409, "Already invoiced");
      }
      if (fail?.()) {
        throw new Error("boom");
      }
      return { invoiced: order };
    },
  });

/** A date and a number too large for JSON: what an output keeps when it is stored and given back. */
const dated = () =>
  defineWorkflow({
    slug: "dated",
    trigger: { type: "http" },
    input: z.object({}),
    run: async () => ({ at: new Date(0), big: 10n ** 20n }),
  });

/** Says « not now » the first time, then answers. */
const busy = (status: number, attempts: { count: number }) =>
  defineWorkflow({
    slug: "busy",
    trigger: { type: "http" },
    input: z.object({}),
    run: async () => {
      attempts.count += 1;
      if (attempts.count === 1) {
        throw new WorkflowError(status, "Not now");
      }
      return "done";
    },
  });

const keysOf = async () =>
  (
    await t.db.execute<{ key: string; state: string }>(
      sql`select key, state from wf.idempotency_keys`,
    )
  ).rows;

describe("an idempotency key on a workflow run in a request", () => {
  it("runs once, then gives the first answer back to a request that repeats it (N)", async () => {
    const engine = await t.engine({ workflows: [], roles: false });
    let replays = 0;
    const onReplay = () => {
      replays += 1;
    };
    const options = { idempotencyKey: "click-1", onReplay };

    const first = await engine.runSync(invoicing(), { order: "o1" }, options);
    const again = await engine.runSync(invoicing(), { order: "o1" }, options);

    expect(first).toEqual({ invoiced: "o1" });
    expect(again).toEqual(first);
    expect(replays).toBe(1);
    expect(await t.effectsOf("o1")).toHaveLength(1);
  });

  it("starts nothing for a request without a key, as before (N)", async () => {
    const engine = await t.engine({ workflows: [], roles: false });
    await engine.runSync(invoicing(), { order: "o1" });
    await engine.runSync(invoicing(), { order: "o1" });
    expect(await t.effectsOf("o1")).toHaveLength(2);
    expect(await keysOf()).toEqual([]);
  });

  it("refuses a key used for another input with a 422, and runs nothing (I)", async () => {
    const engine = await t.engine({ workflows: [], roles: false });
    await engine.runSync(invoicing(), { order: "o1" }, { idempotencyKey: "k" });

    await expect(
      engine.runSync(invoicing(), { order: "o2" }, { idempotencyKey: "k" }),
    ).rejects.toMatchObject({ status: 422 });
    expect(await t.effectsOf("o2")).toHaveLength(0);
  });

  it("refuses a key that is not 1 to 255 printable characters with a 400 (B)", async () => {
    const engine = await t.engine({ workflows: [], roles: false });
    for (const key of ["", "a b", "é", "x".repeat(256)]) {
      await expect(
        engine.runSync(invoicing(), { order: "o1" }, { idempotencyKey: key }),
      ).rejects.toMatchObject({ status: 400 });
    }
    await engine.runSync(invoicing(), { order: "o1" }, { idempotencyKey: "x".repeat(255) });
  });

  it("keeps a refusal of the workflow, and frees the key after a failure (X)", async () => {
    const engine = await t.engine({ workflows: [], roles: false });
    const refused = () =>
      engine.runSync(invoicing(), { order: "refused" }, { idempotencyKey: "r" });
    await expect(refused()).rejects.toMatchObject({ status: 409, message: "Already invoiced" });
    await expect(refused()).rejects.toMatchObject({ status: 409, message: "Already invoiced" });
    expect(await t.effectsOf("refused")).toHaveLength(1);

    let failing = true;
    const flaky = () =>
      engine.runSync(
        invoicing(undefined, () => failing),
        { order: "o3" },
        { idempotencyKey: "f" },
      );
    await expect(flaky()).rejects.toThrow("boom");
    expect(await keysOf()).toEqual([{ key: "r", state: "done" }]);
    failing = false;
    expect(await flaky()).toEqual({ invoiced: "o3" });
  });

  it("gives back what an output holds that JSON does not: a date, a large integer (N)", async () => {
    const engine = await t.engine({ workflows: [], roles: false });
    const options = { idempotencyKey: "dated" };
    const first = await engine.runSync(dated(), {}, options);
    const again = await engine.runSync(dated(), {}, options);

    expect(again).toEqual({ at: new Date(0), big: 10n ** 20n });
    expect(again).toEqual(first);
  });

  it("does not keep a key for the sender of another: the same key is another key (I)", async () => {
    const engine = await t.engine({ workflows: [], roles: false });
    await engine.runSync(invoicing(), { order: "o1" }, { idempotencyKey: "k", scope: "ada" });
    let replayed = false;
    await engine.runSync(
      invoicing(),
      { order: "o1" },
      { idempotencyKey: "k", scope: "grace", onReplay: () => void (replayed = true) },
    );

    expect(replayed).toBe(false);
    expect(await t.effectsOf("o1")).toHaveLength(2);
  });

  it.each([408, 425, 429])(
    "frees the key after a refusal that says not now: %i (X)",
    async (status) => {
      const engine = await t.engine({ workflows: [], roles: false });
      const attempts = { count: 0 };
      const options = { idempotencyKey: `busy-${status}` };

      await expect(engine.runSync(busy(status, attempts), {}, options)).rejects.toMatchObject({
        status,
      });
      expect(await engine.runSync(busy(status, attempts), {}, options)).toBe("done");
    },
  );

  it("lets one of twenty requests with the same key run, from two processes (C)", async () => {
    const engines = await Promise.all([1, 2].map(() => t.engine({ workflows: [], roles: false })));
    const answers = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        engines[index % 2]!.runSync(invoicing(), { order: "o1" }, { idempotencyKey: "dbl" }),
      ),
    );

    expect(new Set(answers.map((answer) => JSON.stringify(answer))).size).toBe(1);
    expect(await t.effectsOf("o1")).toHaveLength(1);
  });

  it("makes a request wait for the call that runs, then gives its answer (C)", async () => {
    const gate = t.gate();
    const engine = await t.engine({ workflows: [], roles: false });
    const first = engine.runSync(invoicing(gate), { order: "o1" }, { idempotencyKey: "w" });
    await gate.reached;
    const second = engine.runSync(invoicing(gate), { order: "o1" }, { idempotencyKey: "w" });
    gate.release();

    expect(await Promise.all([first, second])).toEqual([{ invoiced: "o1" }, { invoiced: "o1" }]);
    expect(await t.effectsOf("o1")).toHaveLength(1);
  });

  it("takes the key of a process that died once its time is over (X)", async () => {
    const engine = await t.engine({ workflows: [], roles: false });
    await engine.runSync(invoicing(), { order: "o9" }, { idempotencyKey: "seed" });
    await t.db.execute(sql`
      update wf.idempotency_keys
      set state = 'running', response = null, until = clock_timestamp() - interval '1 second'
    `);

    expect(await engine.runSync(invoicing(), { order: "o9" }, { idempotencyKey: "seed" })).toEqual({
      invoiced: "o9",
    });
  });

  it("deletes the keys whose time is over, and takes an expired key again (E)", async () => {
    const engine = await t.engine({ workflows: [], roles: false });
    await engine.runSync(invoicing(), { order: "o1" }, { idempotencyKey: "old" });
    await engine.runSync(invoicing(), { order: "o1" }, { idempotencyKey: "fresh" });
    await t.db.execute(
      sql`update wf.idempotency_keys set expires_at = clock_timestamp() - interval '1 second' where key = 'old'`,
    );

    await engine.catchUpOnce();

    expect(await keysOf()).toEqual([{ key: "fresh", state: "done" }]);

    // An expired key not yet deleted is taken again: the call runs, it is not a replay.
    await t.db.execute(
      sql`update wf.idempotency_keys set expires_at = clock_timestamp() - interval '1 second'`,
    );
    let replayed = false;
    await engine.runSync(
      invoicing(),
      { order: "o1" },
      { idempotencyKey: "fresh", onReplay: () => void (replayed = true) },
    );
    expect(replayed).toBe(false);
  });

  it("counts the keys it deletes, at most the limit it is given (B)", async () => {
    const engine = await t.engine({ workflows: [], roles: false });
    for (const key of ["a", "b", "c"]) {
      await engine.runSync(invoicing(), { order: key }, { idempotencyKey: key });
    }
    await t.db.execute(
      sql`update wf.idempotency_keys set expires_at = clock_timestamp() - interval '1 second'`,
    );
    const store = new Store(t.db, "worker-counting-keys", 1000, []);

    expect(await store.deleteExpiredKeys(2)).toBe(2);
    expect(await store.deleteExpiredKeys(2)).toBe(1);
    expect(await store.deleteExpiredKeys(2)).toBe(0);
  });
});

/** An order written in a transaction block, held in it or after it. */
const booking = (gates: { inside?: Gate; after?: Gate; fail?: () => boolean } = {}) =>
  defineWorkflow({
    slug: "booking",
    trigger: { type: "http" },
    input: z.object({ order: z.string() }),
    rollbackOnFailure: false,
    run: async (ctx, { order }) => {
      await transaction("save", async () => {
        await step("write", () => recordEffect(ctx.db, order));
        await gates.inside?.hold();
      });
      await gates.after?.hold();
      if (gates.fail?.()) {
        throw new Error("boom");
      }
      return { booked: order };
    },
  });

/** What the death of a process leaves: nobody renews its key, and its lease runs out. */
const abandonKeys = () =>
  t.db.execute(
    sql`update wf.idempotency_keys set holder = gen_random_uuid(), until = until - interval '1 hour'`,
  );

describe("a request with a key cut while its workflow runs a transaction block", () => {
  it("runs again when nothing was committed, and writes once (X)", async () => {
    const engine = await t.engine({ workflows: [], roles: false });
    const inside = t.gate();
    const options = { idempotencyKey: "cut-inside" };
    const first = engine.runSync(booking({ inside }), { order: "o1" }, options);
    const outcome = first.catch((error: unknown) => error);
    await inside.reached;
    await abandonKeys();

    await expect(engine.runSync(booking(), { order: "o1" }, options)).resolves.toEqual({
      booked: "o1",
    });
    // The first call, alive after all, must not commit beside the second.
    inside.release();
    await expect(outcome).resolves.toMatchObject({ status: 409 });
    expect(await t.effectsOf("o1")).toHaveLength(1);
  });

  it("is refused once the block committed, rather than written twice (X)", async () => {
    const engine = await t.engine({ workflows: [], roles: false });
    const after = t.gate();
    const options = { idempotencyKey: "cut-after" };
    const first = engine.runSync(booking({ after }), { order: "o1" }, options);
    await after.reached;
    await abandonKeys();

    await expect(engine.runSync(booking(), { order: "o1" }, options)).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("already wrote its data"),
    });
    expect(await t.effectsOf("o1")).toHaveLength(1);
    after.release();
    await first;
  });

  it("keeps the key of a call that failed after its block committed (D)", async () => {
    const engine = await t.engine({ workflows: [], roles: false });
    const options = { idempotencyKey: "fails-after" };

    await expect(
      engine.runSync(booking({ fail: () => true }), { order: "o1" }, options),
    ).rejects.toThrow("boom");
    await expect(engine.runSync(booking(), { order: "o1" }, options)).rejects.toMatchObject({
      status: 409,
    });
    expect(await t.effectsOf("o1")).toHaveLength(1);
  });
});
