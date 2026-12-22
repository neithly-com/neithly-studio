import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { emptyEngine, useHarness } from "./harness";

const t = useHarness();

/** Whether a `truncate` of the reset waits for a lock. */
async function truncateWaits() {
  const { rows } = await t.db.execute<{ waits: boolean }>(
    sql`select exists (select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock' and query like 'truncate wf.%') as waits`,
  );
  return rows[0]?.waits ?? false;
}

describe("the reset between two tests of the engine", () => {
  // Another suite of the project, such as that of the test mode's reset in packages/db.
  it("passes a deadlock with a transaction of another suite", async () => {
    let reset: Promise<void> | undefined;
    await t.db.transaction(async (other) => {
      await other.execute(sql`lock table wf.idempotency_keys in row exclusive mode`);
      // Takes the first tables, then waits for the one held here.
      reset = emptyEngine(t.db);
      reset.catch(() => {});
      await expect.poll(truncateWaits).toBe(true);
      // Closes the circle: Postgres ends the reset, which was waiting first.
      await other.execute(sql`lock table wf.steps in row exclusive mode`);
    });
    await expect(reset).resolves.toBeUndefined();
  });
});
