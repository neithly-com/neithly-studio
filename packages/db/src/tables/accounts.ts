import { sql } from "drizzle-orm";
import { index, snakeCase, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/**
 * A person who signs in to the tool (ADR 0039). The first one is made while there is none;
 * then, every route of the API asks a session of one.
 */
export const accountsTable = snakeCase.table(
  "accounts",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Lowercase, as the API writes it: two spellings of one address are one account. */
    email: text().notNull(),
    name: text().notNull(),
    /** scrypt, with its salt and cost: `scrypt$N$r$p$salt$hash`, in base64url. */
    passwordHash: text().notNull(),
    /** `admin`, `developer` or `reader`; the first account is an admin. */
    role: text().notNull().default("admin"),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex().on(table.email)],
);

/**
 * A signed-in browser: the cookie holds a random token, the table only its SHA-256, so that a
 * copy of the database opens no session.
 */
export const sessionsTable = snakeCase.table(
  "sessions",
  {
    /** The SHA-256 of the token, in hexadecimal. */
    id: text().primaryKey(),
    accountId: uuid()
      .notNull()
      .references(() => accountsTable.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [index().on(table.accountId)],
);
