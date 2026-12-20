import { sql } from "drizzle-orm";
import { snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { accountsTable } from "./accounts";

/**
 * A link an admin gives to invite someone (ADR 0039): the SHA-256 of its token, the role the new
 * account gets, and when it ends. Deleted once used, or by an admin.
 */
export const invitationsTable = snakeCase.table("invitations", {
  id: uuid()
    .primaryKey()
    .default(sql`uuidv7()`),
  /** The SHA-256 of the token, in hexadecimal: a copy of the table invites no one. */
  tokenHash: text().notNull().unique(),
  role: text().notNull(),
  /** Gone with its admin: the link was theirs. */
  createdBy: uuid()
    .notNull()
    .references(() => accountsTable.id, { onDelete: "cascade" }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
});
