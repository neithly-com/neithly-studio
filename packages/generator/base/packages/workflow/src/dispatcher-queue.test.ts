import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { useHarness } from "./testing/harness";

const t = useHarness();

describe("the queue of the dispatcher", () => {
  // Audit of 27 Dec: with 70 000 emissions waiting, the query of `lockNextOccurrence` took 33 ms
  // (a sequential scan and a sort of all of them) and the engine turned about 30 of them per second
  // into runs, against about 270 once the query reads an index in the order of `seq`.
  it("finds its next emission by an index in the order of seq, whatever the backlog", async () => {
    await t.db.execute(sql`
      insert into wf.events (name, source, payload_schema) values ('queue.probe', 'test', '{}'::jsonb)
    `);
    await t.db.execute(sql`
      insert into wf.event_occurrences (event_id, payload)
      select e.id, '{}'::jsonb from wf.events e, generate_series(1, 5000) where e.name = 'queue.probe'
    `);
    await t.db.execute(sql`analyze wf.event_occurrences`);

    // The statement of `lockNextOccurrence`, without its lock: the plan of the read is the point.
    const { rows } = await t.db.execute<{ "QUERY PLAN": string }>(sql`
      explain select id from wf.event_occurrences
      where dispatched_at is null order by seq limit 1
    `);
    const plan = rows.map((row) => row["QUERY PLAN"]).join("\n");
    expect(plan).not.toMatch(/Sort/);
    expect(plan).not.toMatch(/Seq Scan/);
  });
});
