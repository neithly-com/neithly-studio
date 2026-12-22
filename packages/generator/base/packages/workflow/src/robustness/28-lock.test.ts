import { setTimeout as delay } from "node:timers/promises";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { lock, step, stepAwareDb, transaction } from "../steps";
import { effects, recordEffect, testWorkflow } from "../testing/fixtures";
import { useHarness } from "../testing/harness";

// `lock`: the answer to two requests that read the same thing, decide, then both write (the
// double booking of the test of 2026-12-22, points 65 and 71).

const t = useHarness();
const db = stepAwareDb(t.db);

/** Books an item once: reads what is booked, naps (the other request reads meanwhile), then writes. */
const booking = (slug: string, locked: boolean) =>
  testWorkflow(
    slug,
    async (_ctx, input) => {
      const { item } = input as { item: string };
      return transaction("reserve", async () => {
        if (locked) {
          await lock("items", item);
        }
        // Through `db`, the transaction of the block: a read on the pool would wait for a connection
        // that the requests waiting for their turn hold.
        const taken = await step(
          "taken",
          async () => (await db.select().from(effects).where(eq(effects.name, item))).length,
        );
        await delay(20);
        if (taken > 0) {
          return "refused";
        }
        await step("book", () => recordEffect(db, item));
        return "booked";
      });
    },
    { type: "http" },
  );

const send = (
  engine: Awaited<ReturnType<typeof t.engine>>,
  workflow: ReturnType<typeof booking>,
  item: string,
  count: number,
) => Promise.all(Array.from({ length: count }, () => engine.runSync(workflow, { item })));

describe("lock, in a request", () => {
  it("lets one of 30 simultaneous requests book an item", async () => {
    const workflow = booking("book-locked", true);
    const engine = await t.engine({ workflows: [workflow], roles: false });

    const answers = await send(engine, workflow, "tent", 30);

    expect(answers.filter((answer) => answer === "booked")).toHaveLength(1);
    expect(await t.effectsOf("tent")).toHaveLength(1);
  });

  // The control: without the lock the same requests book the item several times, which is what
  // makes the test above a proof and not a lucky run.
  it("books it several times without the lock", async () => {
    const workflow = booking("book-unlocked", false);
    const engine = await t.engine({ workflows: [workflow], roles: false });

    await send(engine, workflow, "tent", 30);

    expect((await t.effectsOf("tent")).length).toBeGreaterThan(1);
  });

  it("does not make two items wait for each other", async () => {
    const workflow = booking("book-two", true);
    const engine = await t.engine({ workflows: [workflow], roles: false });

    const started = performance.now();
    const answers = await Promise.all(
      ["tent", "stove", "lamp", "rope"].map((item) => engine.runSync(workflow, { item })),
    );

    expect(answers).toEqual(["booked", "booked", "booked", "booked"]);
    // One nap of 20 ms each, together: waiting for each other would take four times that.
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("lets the next one in once the block is over, rolled back or not", async () => {
    let first = true;
    const workflow = testWorkflow(
      "book-rolled-back",
      async (_ctx, input) => {
        const { item } = input as { item: string };
        return transaction("reserve", async () => {
          await lock("items", item);
          await step("book", () => recordEffect(db, item));
          if (first) {
            first = false;
            throw new Error("boom");
          }
          return "booked";
        });
      },
      { type: "http" },
    );
    const engine = await t.engine({ workflows: [workflow], roles: false });

    const [one, two] = await Promise.allSettled([
      engine.runSync(workflow, { item: "tent" }),
      engine.runSync(workflow, { item: "tent" }),
    ]);

    expect([one.status, two.status].sort()).toEqual(["fulfilled", "rejected"]);
    expect(await t.effectsOf("tent")).toHaveLength(1);
  });

  it("refuses a lock outside of a transaction block, and no value", async () => {
    const outside = testWorkflow("lock-outside", async () => lock("items", "tent"), {
      type: "http",
    });
    const empty = testWorkflow(
      "lock-empty",
      async () => transaction("reserve", () => lock("items", undefined)),
      { type: "http" },
    );
    const engine = await t.engine({ workflows: [outside, empty], roles: false });

    await expect(engine.runSync(outside, {})).rejects.toThrow("belongs in a transaction block");
    await expect(engine.runSync(empty, {})).rejects.toThrow("needs a value to lock");
  });
});
