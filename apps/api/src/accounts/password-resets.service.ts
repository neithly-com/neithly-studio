import { Inject, Injectable } from "@nestjs/common";
import { accountsTable, type Db, passwordResetsTable } from "@repo/db";
import { PASSWORD_RESET_MINUTES, type resetPasswordSchema } from "@repo/schemas";
import { and, eq, gt, sql } from "drizzle-orm";
import type { z } from "zod";

import { accountOf } from "#src/accounts/account-row";
import { AccountsService } from "#src/accounts/accounts.service";
import { invitationHashOf, newInvitationToken } from "#src/accounts/invitations";
import { checkPassword } from "#src/accounts/password-rules";
import { hashPassword, NO_PASSWORD } from "#src/accounts/passwords";
import { SecurityLog } from "#src/accounts/security-log";
import { DB } from "#src/database";
import { refuse } from "#src/refusals";

/**
 * The links that reset a password (ADR 0061). There is no email in the tool yet, so an admin
 * makes the link for a person and gives it as they wish; it is used once, ends in an hour, and
 * only its hash is kept. One link per person at a time: a new one replaces the old.
 */
@Injectable()
export class PasswordResetsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(SecurityLog) private readonly log: SecurityLog,
  ) {}

  /**
   * Makes the link of a person. `force` also stops their password and signs them out everywhere
   * now: for an account that may be in other hands, rather than one that was only forgotten.
   */
  async create(accountId: string, by: string, force: boolean) {
    const token = newInvitationToken();
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_MINUTES * 60 * 1000);
    await this.db.transaction(async (tx) => {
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
      await this.log.note(
        {
          accountId,
          email: row.email,
          kind: force ? "password_reset_forced" : "password_reset_made",
          actorId: by,
        },
        tx as unknown as Db,
      );
    });
    if (force) await this.accounts.closeSessions(accountId);
    return { token, expiresAt: expiresAt.toISOString() };
  }

  /** For the page of the link: whose it is. One answer for a link unknown, used or ended. */
  async read(token: string) {
    const [row] = await this.db
      .select({ email: accountsTable.email })
      .from(passwordResetsTable)
      .innerJoin(accountsTable, eq(accountsTable.id, passwordResetsTable.accountId))
      .where(
        and(
          eq(passwordResetsTable.tokenHash, invitationHashOf(token)),
          gt(passwordResetsTable.expiresAt, sql`now()`),
        ),
      );
    if (!row) throw refuse.notFound("reset_invalid", "This link is no longer valid");
    return row;
  }

  /**
   * The new password, the link used up in the same transaction (of two who open it together, one
   * wins), every session closed, and the person signed in with the new one.
   */
  async use(body: z.output<typeof resetPasswordSchema>, userAgent: string | null) {
    const passwordHash = await hashPassword(body.password);
    const account = await this.db.transaction(async (tx) => {
      const [used] = await tx
        .delete(passwordResetsTable)
        .where(
          and(
            eq(passwordResetsTable.tokenHash, invitationHashOf(body.token)),
            gt(passwordResetsTable.expiresAt, sql`now()`),
          ),
        )
        .returning();
      if (!used) throw refuse.notFound("reset_invalid", "This link is no longer valid");
      const [row] = await tx
        .select()
        .from(accountsTable)
        .where(eq(accountsTable.id, used.accountId));
      checkPassword(body.password, row!);
      const [updated] = await tx
        .update(accountsTable)
        .set({ passwordHash })
        .where(eq(accountsTable.id, used.accountId))
        .returning();
      await this.log.note(
        { accountId: used.accountId, email: row!.email, kind: "password_reset_used", userAgent },
        tx as unknown as Db,
      );
      return updated!;
    });
    await this.accounts.closeSessions(account.id);
    return {
      account: accountOf(account),
      token: await this.accounts.openSession(account.id, userAgent),
    };
  }
}
