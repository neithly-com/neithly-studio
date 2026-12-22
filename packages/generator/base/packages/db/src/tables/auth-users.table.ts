import { boolean, snakeCase, text, timestamp } from "drizzle-orm/pg-core";

import { type Role, ROLES } from "../roles";

/**
 * The people who sign in to the APIs. The sign-in module says who they are; the role they have, and
 * whether they are blocked, are said here alone, and read at each call. A row is made at the first
 * call of a person: block someone rather than delete their row, which would come back.
 */
export const authUsersTable = snakeCase.table("auth_users", {
  /** As the sign-in module gives it. */
  id: text().primaryKey(),
  /** The module that recognised the person first: the same id from another one is someone else. */
  provider: text().notNull(),
  name: text(),
  // Drizzle asks for a first value: a project may have no role yet.
  role: text({ enum: ROLES as unknown as readonly [Role, ...Role[]] }),
  blocked: boolean().notNull().default(false),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
