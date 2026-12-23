import { primaryKey, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { environmentsTable } from "./environments";

/**
 * A variable a person gave Dev, the environment the tool deploys (ADR 0084): the applications get
 * it as they start. Its value is sealed (`KeyVault`, for the environment and the name) and never
 * leaves the platform for a page.
 */
export const environmentVariablesTable = snakeCase.table(
  "environment_variables",
  {
    environmentId: uuid()
      .notNull()
      .references(() => environmentsTable.id, { onDelete: "cascade" }),
    name: text().notNull(),
    value: text().notNull(),
    setAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.environmentId, table.name] })],
);
