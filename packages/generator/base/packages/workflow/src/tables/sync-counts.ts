import { integer, primaryKey, text } from "drizzle-orm/pg-core";

import { instant } from "./columns";
import { wf } from "./schema";

/**
 * How many times a workflow run in the request ended, by slug and by 5 minutes (the finest bucket
 * of the statistics): such a run records nothing else, so this is all the console can chart of it.
 * Not a reference: a workflow run in the requests of its route is not in `wf.workflows`.
 */
export const wfSyncCounts = wf.table(
  "sync_counts",
  {
    slug: text().notNull(),
    /** The start of the 5 minutes, as Postgres tells it. */
    at: instant().notNull(),
    completed: integer().notNull().default(0),
    /** Those that broke: a 5xx. Before revision 25, the refusals were counted here too. */
    failed: integer().notNull().default(0),
    /** Those refused to the caller: a 4xx. 0 in the rows written before revision 25. */
    refused: integer().notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.slug, table.at] })],
);
