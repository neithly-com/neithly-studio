import { accountsTable, type Db, passwordResetsTable } from "@repo/db";
import { PASSWORD_RESET_MINUTES } from "@repo/schemas";
import { eq } from "drizzle-orm";

import { invitationHashOf } from "#src/accounts/invitations";
import { NO_PASSWORD } from "#src/accounts/passwords";
import { SecurityLog } from "#src/accounts/security-log";
import { newToken } from "#src/accounts/token-hash";
import { refuse } from "#src/refusals";

/**
 * Makes the link that resets the password of an account, and writes it in the log of the
 * accounts: from People, by an admin, or on the server, by nobody (ADR 0061). One link per
 * account at a time: a new one replaces the old. Only its hash is kept.
 */
export async function makeResetLink(
  db: Db,
  accountId: string,
  { by, force = false }: { by?: string; force?: boolean } = {},
) {
  const log = new SecurityLog(db);
  const token = newToken();
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_MINUTES * 60 * 1000);
  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(accountsTable).where(eq(accountsTable.id, accountId));
    if (!row) throw refuse.notFound("no_such_person", "No such person");
    await tx.delete(passwordResetsTable).where(eq(passwordResetsTable.accountId, accountId));
    await tx
      .insert(passwordResetsTable)
      .values({ accountId, tokenHash: invitationHashOf(token), expiresAt });
    if (force) {
      await tx
        .update(accountsTable)
        .set({ passwordHash: NO_PASSWORD })
        .where(eq(accountsTable.id, accountId));
    }
    await log.note(
      {
        accountId,
        email: row.email,
        kind: force ? "password_reset_forced" : "password_reset_made",
        actorId: by,
      },
      tx as unknown as Db,
    );
  });
  return { token, expiresAt: expiresAt.toISOString() };
}
