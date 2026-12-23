import { sql } from "drizzle-orm";
import { index, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { accountsTable } from "./accounts";

/**
 * The log of sign-ins and sensitive changes of the accounts (ADR 0061). It outlives an account
 * that is deleted, so it keeps the address it had: `accountId` goes null, `email` stays.
 */
export const securityEventsTable = snakeCase.table(
  "security_events",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    accountId: uuid().references(() => accountsTable.id, { onDelete: "set null" }),
    /** The address of the account when it happened. */
    email: text().notNull(),
    /** Who did it, when it is not the account itself (an admin); null once that admin is gone. */
    actorId: uuid().references(() => accountsTable.id, { onDelete: "set null" }),
    /** What happened, a code the console says in words (`sign_in`, `password_changed`, …). */
    kind: text().notNull(),
    /** Values the sentence holds (the new role, the address changed to), never a secret. */
    detail: text(),
    /** The browser, as it called itself, for the events a request makes. */
    userAgent: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index().on(table.accountId), index().on(table.createdAt)],
);
