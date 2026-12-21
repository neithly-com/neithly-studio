import { jsonb, primaryKey, text, uuid } from "drizzle-orm/pg-core";

import { createdAt, instant } from "./columns";
import { wf } from "./schema";

/** What a finished call gave: its output, or the refusal its workflow decided. */
export type StoredResponse =
  | { ok: true; output: unknown }
  | { ok: false; status: number; message: string };

/**
 * The idempotency keys of the workflows run in a request (ADR 0060): a request that comes back with
 * the same key is not run again, it gets the answer of the first. A durable run keeps its key on
 * `wf.runs` instead.
 */
export const wfIdempotencyKeys = wf.table(
  "idempotency_keys",
  {
    /** Not a reference: a workflow run in the requests of its route is not in `wf.workflows`. */
    slug: text().notNull(),
    key: text().notNull(),
    /** Of the input, so that a key used for another request is told from a repeat. */
    requestHash: text().notNull(),
    state: text({ enum: ["running", "done"] }).notNull(),
    /** The call that runs it, until it is over. */
    holder: uuid().notNull(),
    /** Until when a running call holds the key if its process dies; renewed as it runs. */
    until: instant(),
    response: jsonb().$type<StoredResponse>(),
    createdAt: createdAt(),
    expiresAt: instant().notNull(),
  },
  (table) => [primaryKey({ columns: [table.slug, table.key] })],
);
