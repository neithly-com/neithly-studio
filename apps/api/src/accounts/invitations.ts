import { randomBytes } from "node:crypto";

import { type Db, invitationProjectsTable, invitationsTable, projectsTable } from "@repo/db";
import { INVITATION_DAYS, type Role } from "@repo/schemas";
import { and, eq, gt, sql } from "drizzle-orm";

import { tokenHash } from "#src/accounts/token-hash";

/** A token for a link: 32 random bytes, which nothing derives and nothing repeats. */
export function newInvitationToken() {
  return randomBytes(32).toString("base64url");
}

/** What the table keeps of a token: its SHA-256. */
export function invitationHashOf(token: string) {
  return tokenHash(token);
}

export function invitationEnd(now = Date.now()) {
  return new Date(now + INVITATION_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Uses an invitation up, in the transaction that makes its account: its role and its projects, or
 * undefined for a token that is unknown, used or ended. The row is locked first: of two who open
 * the link together, the second finds nothing. Its projects are read before it is deleted, as they
 * go with it.
 *
 * What is locked of them is the projects, never their rows of the invitation: a deletion holds the
 * project, then takes those rows, and the account would wait for the project while holding them. A
 * project whose deletion ends first is no longer read.
 */
export async function takeInvitation(tx: Db, token: string) {
  const [row] = await tx
    .select({
      id: invitationsTable.id,
      role: invitationsTable.role,
      createdBy: invitationsTable.createdBy,
    })
    .from(invitationsTable)
    .where(
      and(
        eq(invitationsTable.tokenHash, invitationHashOf(token)),
        gt(invitationsTable.expiresAt, sql`now()`),
      ),
    )
    .for("update");
  if (!row) return undefined;
  const projects = await tx
    .select({ id: invitationProjectsTable.projectId })
    .from(invitationProjectsTable)
    .innerJoin(projectsTable, eq(projectsTable.id, invitationProjectsTable.projectId))
    .where(eq(invitationProjectsTable.invitationId, row.id))
    .for("key share", { of: projectsTable });
  await tx.delete(invitationsTable).where(eq(invitationsTable.id, row.id));
  return {
    role: row.role as Role,
    createdBy: row.createdBy,
    projectIds: projects.map(({ id }) => id),
  };
}
