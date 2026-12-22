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

  it("does not make another value, or another scope, wait for a lock that is held", async () => {
    const holding = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const workflow = testWorkflow(
      "lock-held",
      async (_ctx, input) => {
        const { scope, item, hold } = input as { scope: string; item: string; hold?: boolean };
        return transaction("reserve", async () => {
          await lock(scope, item);
          if (hold) {
            holding.resolve();
            await release.promise;
          }
          return `${scope}:${item}`;
        });
      },
      { type: "http" },
    );
    const engine = await t.engine({ workflows: [workflow], roles: false });
    const first = engine.runSync(workflow, { scope: "items", item: "tent", hold: true });
    await holding.promise;

    // The lock of the tent is held, and nothing releases it until these are over.
    await expect(engine.runSync(workflow, { scope: "items", item: "stove" })).resolves.toBe(
      "items:stove",
    );
    await expect(engine.runSync(workflow, { scope: "members", item: "tent" })).resolves.toBe(
      "members:tent",
    );

    // The same value of the same scope waits for it.
    let same: string | undefined;
    const waiting = engine
      .runSync(workflow, { scope: "items", item: "tent" })
      .then((answer) => (same = answer as string));
    await delay(150);
    expect(same).toBeUndefined();
    release.resolve();
    await first;
    await waiting;
    expect(same).toBe("items:tent");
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
