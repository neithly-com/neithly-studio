import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { defineEvent, defineWorkflow } from "../registry";
import { purgeExpired } from "../retention";
import { step } from "../steps";
import { useHarness, waitUntil } from "../testing/harness";

const t = useHarness();

const paid = defineEvent("paid", z.object({ order: z.string() }));
const ship = defineWorkflow({
  slug: "ship",
  trigger: { type: "event", event: "paid" },
  input: z.object({ order: z.string() }),
  run: async () => {
    await step("label", async () => "label");
  },
});

const count = async (table: string) => {
  const { rows } = await t.db.execute<{ count: number }>(
    sql`select count(*)::int as count from ${sql.raw(`wf.${table}`)}`,
  );
  return rows[0]!.count;
};

/** Everything happened `days` ago. */
const age = async (days: number) => {
  await t.db
    .execute(sql`update wf.runs set created_at = created_at - make_interval(days => ${days}::int),
    finished_at = finished_at - make_interval(days => ${days}::int)`);
  await t.db.execute(sql`update wf.event_occurrences
    set created_at = created_at - make_interval(days => ${days}::int)`);
};

const shipped = async () => {
  const engine = await t.engine({ workflows: [ship], events: [paid] });
  await engine.emit("paid", { order: "A1" });
  await waitUntil("the run to end", async () => {
    const { rows } = await t.db.execute<{ found: number }>(
      sql`select 1 as found from wf.runs where status = 'completed'`,
    );
    return rows.length === 1;
  });
  await engine.stop();
};

describe("how long runs are kept", () => {
  it("keeps a run, its steps and its event before the duration is over", async () => {
    await shipped();
    await age(89);

    await purgeExpired(t.db, 90, 100);

    expect([await count("runs"), await count("steps"), await count("event_occurrences")]).toEqual([
      1, 1, 1,
    ]);
  });

  it("deletes a finished run, its steps and its event after the duration", async () => {
    await shipped();
    await age(91);

    await purgeExpired(t.db, 90, 100);

    expect([await count("runs"), await count("steps"), await count("event_occurrences")]).toEqual([
      0, 0, 0,
    ]);
  });

  it("keeps a run that is not over, and the events sent since it started", async () => {
    await shipped();
    await t.db.execute(sql`update wf.runs set status = 'sleeping', finished_at = null`);
    await age(91);
    await t.db.execute(
      sql`update wf.event_occurrences set created_at = created_at + interval '1 hour'`,
    );
    await t.db.execute(sql`update wf.runs set trigger_occurrence_id = null`);

    await purgeExpired(t.db, 90, 100);

    expect([await count("runs"), await count("event_occurrences")]).toEqual([1, 1]);
  });

  it("keeps the events sent since a failed run it keeps, which may be retried", async () => {
    await shipped();
    await age(91);
    await t.db.execute(
      sql`update wf.event_occurrences set created_at = created_at + interval '1 hour'`,
    );
    await t.db.execute(sql`update wf.runs
      set status = 'failed', finished_at = clock_timestamp(), trigger_occurrence_id = null`);

    await purgeExpired(t.db, 90, 100);

    expect([await count("runs"), await count("event_occurrences")]).toEqual([1, 1]);
  });

  it("keeps an old event that a run it keeps still holds", async () => {
    await shipped();
    await age(91);
    await t.db.execute(sql`update wf.runs set finished_at = clock_timestamp()`);

    await purgeExpired(t.db, 90, 100);

    expect([await count("runs"), await count("event_occurrences")]).toEqual([1, 1]);
  });

  it("deletes the problems of calls after the duration", async () => {
    await t.db.execute(sql`insert into wf.sync_failures (slug, at, status, message)
      values ('ship', clock_timestamp() - interval '91 days', 500, 'old'),
             ('ship', clock_timestamp(), 500, 'new')`);

    await purgeExpired(t.db, 90, 100);

    expect(await count("sync_failures")).toBe(1);
  });

  it("says there is more when a pass reaches its limit", async () => {
    await shipped();
    await age(91);

    expect(await purgeExpired(t.db, 90, 1)).toBe(true);
    expect(await purgeExpired(t.db, 90, 1)).toBe(false);
  });

  it("is done by the engine as it runs, and not at all for 0 days", async () => {
    await shipped();
    await age(91);

    const kept = await t.engine({ workflows: [ship], events: [paid], retentionDays: 0 });
    await kept.stop();
    expect(await count("runs")).toBe(1);

    await t.engine({ workflows: [ship], events: [paid] });
    await waitUntil("the purge", async () => (await count("runs")) === 0);
  });
});
