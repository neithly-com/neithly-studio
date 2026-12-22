import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { sql } from "drizzle-orm";
import { describe, expect, it, onTestFinished } from "vitest";

import type { WorkflowContext } from "../context";
import type { EngineContext } from "../current";
import { recordEffect, testEvent, testWorkflow } from "../testing/fixtures";
import { useHarness } from "../testing/harness";

// A transaction Postgres refuses because of another one (a deadlock, a serialization failure) runs
// again, in a request and in a run, unless it called another service.

const t = useHarness();

const lock = (ctx: WorkflowContext, key: number) =>
  ctx.db.execute(sql`select pg_advisory_xact_lock(${key})`);

/** Two calls, each past its first lock before either asks the second: a deadlock for sure. */
function crossedLocks() {
  let arrived = 0;
  const both = Promise.withResolvers<void>();
  return async () => {
    arrived += 1;
    if (arrived === 2) both.resolve();
    // A replay comes here again, and finds it open.
    await both.promise;
  };
}

const emitted = async (name: string) => {
  const { rows } = await t.db.execute<{ count: number }>(
    sql`select count(*)::int as count from wf.event_occurrences o
      join wf.events e on e.id = o.event_id where e.name = ${name}`,
  );
  return rows[0]!.count;
};

const effectCount = async () => {
  const { rows } = await t.db.execute<{ count: number }>(
    sql`select count(*)::int as count from wf_robustness.effects`,
  );
  return rows[0]!.count;
};

async function engine() {
  return t.engine({ workflows: [], events: [testEvent("conflict.written")], roles: false });
}

const input = (value: unknown) => value as { first: number; second: number };

/** Writes and emits, then locks two keys in the order of its input. */
function inOneStep(slug: string, meet: () => Promise<void>, call?: () => Promise<unknown>) {
  return testWorkflow(slug, (ctx, value) =>
    ctx.step(
      "write",
      async () => {
        await call?.();
        await lock(ctx, input(value).first);
        await recordEffect(ctx.db, "written");
        await ctx.emit("conflict.written", {});
        await meet();
        await lock(ctx, input(value).second);
        return "done";
      },
      { transactional: true },
    ),
  );
}

/** The same in a transaction block of two steps. */
function inABlock(slug: string, meet: () => Promise<void>) {
  return testWorkflow(slug, (ctx, value) =>
    (ctx as EngineContext).transaction("both", async (block) => {
      await block.step("first", async () => {
        await lock(block, input(value).first);
        await recordEffect(block.db, "written");
        await block.emit("conflict.written", {});
        await meet();
      });
      await block.step("second", async () => {
        await lock(block, input(value).second);
      });
      return "done";
    }),
  );
}

const ONE_WAY = { first: 7001, second: 7002 };
const THE_OTHER = { first: 7002, second: 7001 };

describe("a transaction refused because of another one", () => {
  it.each([
    ["transactional step", inOneStep],
    ["transaction block", inABlock],
  ])("runs again in a request, its writes made once: %s", async (_name, make) => {
    const app = await engine();
    const workflow = make("conflict-request", crossedLocks());

    await expect(
      Promise.all([app.runSync(workflow, ONE_WAY), app.runSync(workflow, THE_OTHER)]),
    ).resolves.toEqual(["done", "done"]);

    expect(await effectCount()).toBe(2);
    expect(await emitted("conflict.written")).toBe(2);
  });

  it.each([
    ["transactional step", inOneStep],
    ["transaction block", inABlock],
  ])("runs again in a run, whatever its attempts: %s", async (_name, make) => {
    const workflow = make("conflict-run", crossedLocks());
    const app = await t.engine({
      workflows: [workflow],
      events: [testEvent("conflict.written")],
      roles: false,
    });
    const first = await app.trigger(workflow.slug, ONE_WAY);
    const second = await app.trigger(workflow.slug, THE_OTHER);

    await expect(Promise.all([app.execute(first), app.execute(second)])).resolves.toEqual([
      "completed",
      "completed",
    ]);

    expect(await effectCount()).toBe(2);
    expect(await emitted("conflict.written")).toBe(2);
  });

  it("is not run again once it called another service", async () => {
    let calls = 0;
    const server = createServer((_request, response) => {
      calls += 1;
      response.end("ok");
    }).listen(0, "127.0.0.1");
    await once(server, "listening");
    onTestFinished(() => void server.close());
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    const app = await engine();
    const workflow = inOneStep("conflict-sent", crossedLocks(), () => fetch(url));

    const ends = await Promise.allSettled([
      app.runSync(workflow, ONE_WAY),
      app.runSync(workflow, THE_OTHER),
    ]);

    expect(ends.map((end) => end.status).toSorted()).toEqual(["fulfilled", "rejected"]);
    expect(ends.find((end) => end.status === "rejected")?.reason).toMatchObject({
      cause: { code: "40P01" },
    });
    expect(calls).toBe(2);
  });

  it("fails as it is once refused six times", async () => {
    const app = await engine();
    let runs = 0;
    const refused = Object.assign(new Error("could not serialize access"), { code: "40001" });
    const workflow = testWorkflow("conflict-forever", (ctx) =>
      ctx.step(
        "write",
        async () => {
          runs += 1;
          throw refused;
        },
        { transactional: true },
      ),
    );

    await expect(app.runSync(workflow, {})).rejects.toBe(refused);

    expect(runs).toBe(6);
  });

  it("emits again in the next attempt of a step what its rollback took", async () => {
    const app = await engine();
    let runs = 0;
    const workflow = testWorkflow("conflict-emit-again", (ctx) =>
      ctx.step(
        "write",
        async () => {
          await ctx.emit("conflict.written", {});
          runs += 1;
          if (runs === 1) throw new Error("boom");
        },
        { transactional: true, attempts: 2, backoff: "1ms" },
      ),
    );

    await app.runSync(workflow, {});

    expect(await emitted("conflict.written")).toBe(1);
  });
});
