import { type SQL, sql } from "drizzle-orm";

import type { WorkflowDb } from "./context";

/** How long a finished run is kept when the app says nothing. */
export const DEFAULT_RETENTION_DAYS = 90;

const rows = async (db: WorkflowDb, query: SQL) => {
  // Counted in SQL: what `execute` returns depends on the driver's mode.
  const result = await db.execute(sql`with gone as (${query} returning 1)
    select count(*)::int as count from gone`);
  const [first] = Array.isArray(result) ? result : [result];
  return Number(first?.rows?.[0]?.count ?? 0);
};

/**
 * Deletes what has been over for more than `days`, at most `limit` rows of each kind: the finished
 * runs with their steps, the events and the problems of calls. Their inputs and outputs may hold
 * personal data. Returns whether a kind reached the limit, so that another pass is worth it.
 *
 * A run that is not over is never deleted, nor any event sent since the oldest of them started: it
 * may still be the one it waits for. A failed run still kept holds them too, as it can be retried. Every app of the database is purged, so the shortest duration
 * of those that share it is the one that holds.
 */
export async function purgeExpired(db: WorkflowDb, days: number, limit: number) {
  const cutoff = sql`clock_timestamp() - make_interval(days => ${days}::int)`;
  const unfinished = sql`('pending', 'running', 'sleeping', 'waiting', 'paused', 'blocked')`;
  const counts = [
    // `skip locked`: another process purges too, and a retry may be taking a failed run back.
    await rows(
      db,
      sql`delete from wf.runs where id in (
        select id from wf.runs
        where created_at < ${cutoff} and finished_at < ${cutoff} and status not in ${unfinished}
        order by created_at limit ${limit} for update skip locked)`,
    ),
    await rows(
      db,
      sql`delete from wf.event_occurrences where id in (
        select o.id from wf.event_occurrences o
        where o.created_at < ${cutoff} and o.dispatched_at is not null
          and not exists (select 1 from wf.runs r where r.trigger_occurrence_id = o.id)
          and o.created_at < coalesce(
            (select min(created_at) from wf.runs where status in ${unfinished} or status = 'failed'),
            'infinity')
        limit ${limit} for update skip locked)`,
    ),
    await rows(
      db,
      sql`delete from wf.sync_failures where id in (
        select id from wf.sync_failures where at < ${cutoff} limit ${limit} for update skip locked)`,
    ),
  ];
  return counts.some((count) => count === limit);
}
