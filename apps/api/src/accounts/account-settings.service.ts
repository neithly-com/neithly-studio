import { Inject, Injectable } from "@nestjs/common";
import { accountsTable, type Db, sessionsTable } from "@repo/db";
import type {
  Account,
  changeEmailSchema,
  changePasswordSchema,
  deleteAccountSchema,
  SessionInfo,
} from "@repo/schemas";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import type { z } from "zod";

import { accountOf } from "#src/accounts/account-row";
import { AccountsService, sessionIdOf } from "#src/accounts/accounts.service";
import { checkPassword } from "#src/accounts/password-rules";
import { hashPassword } from "#src/accounts/passwords";
import { PeopleService } from "#src/accounts/people.service";
import { SecurityLog } from "#src/accounts/security-log";
import { DB } from "#src/database";
import { isUniqueViolation } from "#src/postgres-errors";
import { refuse } from "#src/refusals";

/** The unique index of the addresses, which drizzle-kit names. */
const EMAIL_INDEX = "accounts_email_index";

/**
 * What a person does to their own account (ADR 0061): their name, their address, their password,
 * their open sessions, and leaving. Each change that matters asks the current password again, so
 * that a session left open on a shared screen cannot take the account over, and each is logged.
 */
@Injectable()
export class AccountSettingsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(PeopleService) private readonly people: PeopleService,
    @Inject(SecurityLog) private readonly log: SecurityLog,
  ) {}

  private async rowOf(account: Account) {
    const [row] = await this.db
      .select()
      .from(accountsTable)
      .where(eq(accountsTable.id, account.id));
    if (!row) throw refuse.unauthorized("sign_in_first", "Sign in first");
    return row;
  }

  async rename(account: Account, name: string, userAgent: string | null) {
    const row = await this.rowOf(account);
    if (row.name === name) return accountOf(row);
    const [updated] = await this.db
      .update(accountsTable)
      .set({ name })
      .where(eq(accountsTable.id, account.id))
      .returning();
    await this.log.note({ accountId: row.id, email: row.email, kind: "name_changed", userAgent });
    return accountOf(updated!);
  }

  /**
   * The new password, and every other session closed: if someone else had the account, they are
   * out. The session that asked stays.
   */
  async changePassword(
    account: Account,
    token: string | undefined,
    body: z.output<typeof changePasswordSchema>,
    userAgent: string | null,
  ) {
    const row = await this.rowOf(account);
    await this.accounts.checkCurrentPassword(row, body.currentPassword);
    checkPassword(body.password, row);
    await this.db
      .update(accountsTable)
      .set({ passwordHash: await hashPassword(body.password) })
      .where(eq(accountsTable.id, account.id));
    await this.accounts.closeSessions(account.id, token);
    await this.log.note({
      accountId: row.id,
      email: row.email,
      kind: "password_changed",
      userAgent,
    });
  }

  async changeEmail(
    account: Account,
    body: z.output<typeof changeEmailSchema>,
    userAgent: string | null,
  ) {
    const row = await this.rowOf(account);
    await this.accounts.checkCurrentPassword(row, body.currentPassword);
    if (row.email === body.email) return accountOf(row);
    try {
      const [updated] = await this.db
        .update(accountsTable)
        .set({ email: body.email })
        .where(eq(accountsTable.id, account.id))
        .returning();
      await this.log.note({
        accountId: row.id,
        email: body.email,
        kind: "email_changed",
        detail: row.email,
        userAgent,
      });
      return accountOf(updated!);
    } catch (error) {
      if (isUniqueViolation(error, EMAIL_INDEX)) {
        throw refuse.conflict("email_taken", "An account has this email address already");
      }
      throw error;
    }
  }

  async sessions(account: Account, token: string | undefined): Promise<SessionInfo[]> {
    const rows = await this.db
      .select()
      .from(sessionsTable)
      .where(and(eq(sessionsTable.accountId, account.id), gt(sessionsTable.expiresAt, sql`now()`)))
      .orderBy(desc(sessionsTable.createdAt));
    const current = token === undefined ? undefined : sessionIdOf(token);
    return rows.map((row) => ({
      id: row.id,
      current: row.id === current,
      userAgent: row.userAgent,
      createdAt: row.createdAt.toISOString(),
      lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    }));
  }

  /** Only a session of the account itself: another's id finds nothing (false). */
  async closeSession(account: Account, sessionId: string, userAgent: string | null) {
    const gone = await this.db
      .delete(sessionsTable)
      .where(and(eq(sessionsTable.id, sessionId), eq(sessionsTable.accountId, account.id)))
      .returning({ id: sessionsTable.id });
    if (gone.length === 0) return false;
    await this.log.note({
      accountId: account.id,
      email: account.email,
      kind: "sessions_closed",
      detail: "one",
      userAgent,
    });
    return true;
  }

  /** Every session, this one too: the browser then shows the sign-in again. */
  async closeAllSessions(account: Account, userAgent: string | null) {
    await this.accounts.closeSessions(account.id);
    await this.log.note({
      accountId: account.id,
      email: account.email,
      kind: "sessions_closed",
      detail: "all",
      userAgent,
    });
  }

  /** Leaving: the password again, and never the last admin (the tool must keep one). */
  async remove(account: Account, body: z.output<typeof deleteAccountSchema>) {
    const row = await this.rowOf(account);
    await this.accounts.checkCurrentPassword(row, body.password);
    await this.people.remove(account.id, account.id);
  }
}
