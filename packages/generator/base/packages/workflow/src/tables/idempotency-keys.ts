import { index, jsonb, primaryKey, text, uuid } from "drizzle-orm/pg-core";

import { createdAt, instant } from "./columns";
import { wf } from "./schema";

/** What a finished call gave: its output, or the refusal its workflow decided. */
export type StoredResponse =
  | { ok: true; output: unknown }
  | { ok: false; status: number; message: string };

/**
 * The idempotency keys of the workflows run in a request: a request that comes back with
 * the same key is not run again, it gets the answer of the first. A durable run keeps its key on
 * `wf.runs` instead.
 */
export const wfIdempotencyKeys = wf.table(
  "idempotency_keys",
  {
    /** Not a reference: a workflow run in the requests of its route is not in `wf.workflows`. */
    slug: text().notNull(),
    /** Who sends it: a key means something for one caller only. Empty when nothing says who. */
    scope: text().notNull().default(""),
    key: text().notNull(),
    /** Of the input, so that a key used for another request is told from a repeat. */
    requestHash: text().notNull(),
    /** `committed`: a transaction block of the call wrote, and no answer is kept yet. */
    state: text({ enum: ["running", "committed", "done"] }).notNull(),
    /** The call that runs it, until it is over. */
    holder: uuid().notNull(),
    /** Until when a running call holds the key if its process dies; renewed as it runs. */
    until: instant(),
    response: jsonb().$type<StoredResponse>(),
    createdAt: createdAt(),
    expiresAt: instant().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.slug, table.scope, table.key] }),
    // What the cleanup of the expired keys reads.
    index().on(table.expiresAt),
  ],
);
