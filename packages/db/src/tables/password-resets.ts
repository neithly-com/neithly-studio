import { sql } from "drizzle-orm";
import { snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { accountsTable } from "./accounts";

/**
 * A link an admin gives to someone who lost their password (ADR 0061): the SHA-256 of its token
 * and when it ends. One per account at a time (a new one replaces the old), deleted once used.
 */
export const passwordResetsTable = snakeCase.table("password_resets", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  accountId: uuid()
    .notNull()
    .unique()
    .references(() => accountsTable.id, { onDelete: "cascade" }),
  /** The SHA-256 of the token, in hexadecimal: a copy of the table resets nothing. */
  tokenHash: text().notNull().unique(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
});
