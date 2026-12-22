import { index, integer, text } from "drizzle-orm/pg-core";

import { id, instant } from "./columns";
import { wf } from "./schema";

/**
 * The last calls run in the request that were refused or that failed, with their cause: such a
 * call leaves no run to read it on. The engine keeps the last 20 of each workflow. Never the input
 * of the call, which may hold personal data.
 * Not a reference: a workflow run in the requests of its route is not in `wf.workflows`.
 */
export const wfSyncFailures = wf.table(
  "sync_failures",
  {
    id: id(),
    slug: text().notNull(),
    /** When the call ended, as Postgres tells it. */
    at: instant().notNull(),
    /** The status it answered: 4xx for a refusal, 5xx for a failure. */
    status: integer().notNull(),
    message: text().notNull(),
    /** The trace of its request, which its lines of the log carry; none without telemetry. */
    traceId: text(),
  },
  (table) => [index().on(table.slug, table.at, table.id)],
);
