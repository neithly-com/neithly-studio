import { sql } from "drizzle-orm";
import { snakeCase, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { accountsTable } from "./accounts";

/** A project of a user: the monorepo the platform generates, wherever it runs. */
export const projectsTable = snakeCase.table(
  "projects",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    /** In the addresses of the console: chosen at creation, fixed afterwards. */
    slug: text().notNull(),
    name: text().notNull(),
    /** Its icon and its colour in the console, by their names there; none by default. */
    icon: text(),
    color: text(),
    /** The band at the top of its page, by the name of a colour of the console; none by default. */
    banner: text(),
    /** What it is for, in a sentence or two, on its card; empty by default. */
    description: text().notNull().default(""),
    /** Words to find it by on the home page, in the order given; none by default. */
    tags: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** The group of the home page it is filed in (« Clients », « Interne »); none: on its own. */
    group: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** When someone last opened it in the console, and who (ADR 0079); no history is kept. */
    openedAt: timestamp({ withTimezone: true }),
    /** A removed account leaves the date, with no name. */
    openedBy: uuid().references(() => accountsTable.id, { onDelete: "set null" }),
  },
  (table) => [uniqueIndex().on(table.slug)],
);
