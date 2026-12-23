import { index, primaryKey, snakeCase, timestamp, uuid } from "drizzle-orm/pg-core";

import { accountsTable } from "./accounts";
import { projectsTable } from "./projects";

/**
 * A project a developer or a reader reaches (ADR 0066). An admin reaches them all with no row;
 * a row an admin still has serves again if they stop being one. It holds no role: the role is the
 * one of the account.
 */
export const projectMembersTable = snakeCase.table(
  "project_members",
  {
    projectId: uuid()
      .notNull()
      .references(() => projectsTable.id, { onDelete: "cascade" }),
    accountId: uuid()
      .notNull()
      .references(() => accountsTable.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.accountId] }),
    index().on(table.accountId),
  ],
);
