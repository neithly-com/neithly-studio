import { sql } from "drizzle-orm";
import { primaryKey, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { accountsTable } from "./accounts";
import { projectsTable } from "./projects";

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
  /**
   * The token again, sealed with ENVIRONMENT_KEYS_SECRET for this invitation, so that an admin can
   * read the link while it waits (ADR 0066). Null: made before that, or without the secret.
   */
  token: text(),
  role: text().notNull(),
  /** Gone with its admin: the link was theirs. */
  createdBy: uuid()
    .notNull()
    .references(() => accountsTable.id, { onDelete: "cascade" }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
});

/** The projects the account of an invitation is assigned to when it is made (ADR 0066). */
export const invitationProjectsTable = snakeCase.table(
  "invitation_projects",
  {
    invitationId: uuid()
      .notNull()
      .references(() => invitationsTable.id, { onDelete: "cascade" }),
    projectId: uuid()
      .notNull()
      .references(() => projectsTable.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.invitationId, table.projectId] })],
);
