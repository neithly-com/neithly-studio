import { sql } from "drizzle-orm";
import { type AnyPgColumn, bigint, index, jsonb, text, uuid } from "drizzle-orm/pg-core";

import { createdAt, id, instant } from "./columns";
import { wfEvents } from "./events";
import { wfRuns } from "./runs";
import { wf } from "./schema";

/** The emissions: the outbox of the dispatcher, then their history. */
export const wfEventOccurrences = wf.table(
  "event_occurrences",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => wfEvents.id),
    payload: jsonb().notNull(),
    sourceRunId: uuid().references((): AnyPgColumn => wfRuns.id, { onDelete: "set null" }),
    sourceStepKey: text(),
    /**
     * The order in which the emissions were recorded. Unlike `created_at`, it does not go back with
     * the clock of Postgres: `waitFor` tells by it what came since the start of a run.
     */
    seq: bigint({ mode: "number" }).generatedAlwaysAsIdentity(),
    createdAt: createdAt(),
    /** Empty until the dispatcher has handled the emission. */
    dispatchedAt: instant(),
  },
  (table) => [
    // The age of the oldest emission waiting, for the admin API.
    index()
      .on(table.createdAt)
      .where(sql`${table.dispatchedAt} is null`),
    // The queue of the dispatcher, which takes the oldest by `seq` (`lockNextOccurrence`): without
    // this index each dispatch reads and sorts every pending emission, and a large backlog slows
    // itself down.
    index()
      .on(table.seq)
      .where(sql`${table.dispatchedAt} is null`),
    // The emissions that arrived before their wait.
    index().on(table.eventId, table.seq),
    // The emissions of a run, which its deletion sets to null.
    index()
      .on(table.sourceRunId)
      .where(sql`${table.sourceRunId} is not null`),
    // The correlation of the waits: `payload @> match`.
    index().using("gin", table.payload),
  ],
);
