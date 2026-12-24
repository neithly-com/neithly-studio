import { randomBytes } from "node:crypto";

import { HttpException, Inject, Injectable } from "@nestjs/common";
import { accountsTable, type Db, sessionsTable } from "@repo/db";
import type { firstAccountSchema, signInSchema } from "@repo/schemas";
import { and, eq, gt, isNull, lte, ne, sql } from "drizzle-orm";
import type { z } from "zod";

import { accountOf } from "#src/accounts/account-row";
import { checkPassword } from "#src/accounts/password-rules";
import {
  hashPassword,
  NO_PASSWORD,
  noAccountHashOf,
  verifyPassword,
} from "#src/accounts/passwords";
import { SecurityLog } from "#src/accounts/security-log";
import { SESSION_DAYS } from "#src/accounts/session-cookie";
import { MAX_FAILURES_OF_ALL, SignInLimit } from "#src/accounts/sign-in-limit";
import { tokenHash } from "#src/accounts/token-hash";
import { DB } from "#src/database";
import { refuse } from "#src/refusals";

/** What the table keeps of a token: its SHA-256, so that a copy of the table opens nothing. */
export function sessionIdOf(token: string) {
  return tokenHash(token);
}

/** A wrong address or password: one answer for both, so that it tells no address apart. */
export class WrongSignIn extends HttpException {
  constructor() {
    super(
      { statusCode: 401, problem: "wrong_credentials", message: "Wrong email or password" },
      401,
    );
  }
}

/**
 * The accounts of the tool and their sessions (ADR 0039). While there is none, the first one is
 * made by whoever opens the tool; then every route asks a session.
 */
@Injectable()
export class AccountsService {
  private readonly limit = new SignInLimit();

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(SecurityLog) private readonly log: SecurityLog,
  ) {}

  async hasAccounts() {
    const [row] = await this.db.select({ id: accountsTable.id }).from(accountsTable).limit(1);
    return row !== undefined;
  }

  /**
   * Opens a session, whatever way the person proved who they are (password, passkey, GitHub,
   * invitation). An account an admin disabled gets none, here, so that no way in forgets it.
   */
  async openSession(accountId: string, userAgent?: string | null) {
    const [who] = await this.db
      .select({ email: accountsTable.email, disabledAt: accountsTable.disabledAt })
      .from(accountsTable)
      .where(eq(accountsTable.id, accountId));
    if (!who) throw refuse.unauthorized("sign_in_first", "Sign in first");
    if (who.disabledAt) {
      await this.log.note({ accountId, email: who.email, kind: "sign_in_refused", userAgent });
      throw refuse.forbidden("account_disabled", "This account is disabled: ask an admin");
    }
    const token = randomBytes(32).toString("base64url");
    await this.db.insert(sessionsTable).values({
      id: sessionIdOf(token),
      accountId,
      userAgent: userAgent?.slice(0, 300),
      expiresAt: new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000),
    });
    await this.log.note({ accountId, email: who.email, kind: "sign_in", userAgent });
    // Each sign-in is a good moment to forget the sessions that ended.
    await this.db.delete(sessionsTable).where(lte(sessionsTable.expiresAt, sql`now()`));
    return token;
  }

  /**
   * The first account, an admin, and its session. Under a lock, so that of two people who open
   * the tool at once, one makes it and the other gets 409.
   */
  async createFirst(body: z.output<typeof firstAccountSchema>, userAgent?: string | null) {
    checkPassword(body.password, body);
    const passwordHash = await hashPassword(body.password);
    const account = await this.db.transaction(async (tx) => {
      await tx.execute(sql`lock table ${accountsTable} in exclusive mode`);
      const [existing] = await tx.select({ id: accountsTable.id }).from(accountsTable).limit(1);
      if (existing) {
        throw refuse.conflict("account_exists", "The tool has an account already: sign in");
      }
      const [row] = await tx
        .insert(accountsTable)
        .values({ email: body.email, name: body.name, passwordHash, role: "admin" })
        .returning();
      return accountOf(row!);
    });
    return { account, token: await this.openSession(account.id, userAgent) };
  }

  /**
   * Signs in with a password. Failures are counted so that guessing stays slow, and so that a
   * stranger who fails on purpose never keeps the owner out: a browser that signed in before
   * (`known`, see known-device.ts) is not held by the failures of the others, only by its own,
   * which only a holder of its cookie can make. Everyone else waits after 5 failures of their
   * client, and after 50 of any client (a guesser changes client).
   */
  async signIn(
    { email, password }: z.output<typeof signInSchema>,
    userAgent?: string | null,
    client = "",
    isKnown: (account: { id: string; passwordHash: string }) => boolean = () => false,
  ) {
    const [row] = await this.db.select().from(accountsTable).where(eq(accountsTable.email, email));
    const known = row !== undefined && isKnown(row);
    const own = known ? `device ${row.id}` : `${client} ${email}`;
    const wait = known
      ? this.limit.waitFor(own)
      : Math.max(this.limit.waitFor(own), this.limit.waitFor(email, MAX_FAILURES_OF_ALL));
    if (wait > 0) {
      throw refuse.tooMany(
        "too_many_sign_ins",
        `Too many failed sign-ins: try again in ${Math.ceil(wait / 60_000)} minutes`,
        { minutes: Math.ceil(wait / 60_000) },
      );
    }
    const right = await verifyPassword(password, row?.passwordHash ?? (await noAccountHashOf()));
    if (!row || !right) {
      this.limit.failed(own);
      if (!known) this.limit.failed(email);
      if (row)
        await this.log.note({ accountId: row.id, email, kind: "sign_in_refused", userAgent });
      throw new WrongSignIn();
    }
    this.limit.succeeded(own);
    return {
      account: accountOf(row),
      token: await this.openSession(row.id, userAgent),
      device: { id: row.id, passwordHash: row.passwordHash },
    };
  }

  /**
   * Checks the password an account must give again before a sensitive change, counted as a
   * sign-in is: five wrong in 15 minutes and it waits. An account with no password (GitHub made
   * it) has none to give, and the session is enough.
   */
  async checkCurrentPassword(
    row: Pick<typeof accountsTable.$inferSelect, "id" | "passwordHash">,
    password: string | undefined,
  ) {
    if (row.passwordHash === NO_PASSWORD) return;
    const key = `account:${row.id}`;
    const wait = this.limit.waitFor(key);
    if (wait > 0) {
      throw refuse.tooMany(
        "too_many_sign_ins",
        `Too many failed attempts: try again in ${Math.ceil(wait / 60_000)} minutes`,
        { minutes: Math.ceil(wait / 60_000) },
      );
    }
    if (password === undefined || !(await verifyPassword(password, row.passwordHash))) {
      this.limit.failed(key);
      throw refuse.forbidden("wrong_current_password", "The current password is wrong");
    }
    this.limit.succeeded(key);
  }

  /** Signs an account out of every session but the one given (none given: all of them). */
  async closeSessions(accountId: string, keepToken?: string) {
    await this.db
      .delete(sessionsTable)
      .where(
        and(
          eq(sessionsTable.accountId, accountId),
          keepToken === undefined ? undefined : ne(sessionsTable.id, sessionIdOf(keepToken)),
        ),
      );
  }

  async accountById(id: string) {
    const [row] = await this.db.select().from(accountsTable).where(eq(accountsTable.id, id));
    return row ? accountOf(row) : undefined;
  }

  /** The account of a session that has not ended, if the token opens one. */
  async accountOf(token: string | undefined) {
    if (token === undefined) return undefined;
    const [row] = await this.db
      .select({ account: accountsTable })
      .from(sessionsTable)
      .innerJoin(accountsTable, eq(accountsTable.id, sessionsTable.accountId))
      .where(
        and(
          eq(sessionsTable.id, sessionIdOf(token)),
          gt(sessionsTable.expiresAt, sql`now()`),
          isNull(accountsTable.disabledAt),
        ),
      );
    if (!row) return undefined;
    // The date of the last use, at the minute, as for the API keys.
    await this.db
      .update(sessionsTable)
      .set({ lastUsedAt: sql`now()` })
      .where(
        and(
          eq(sessionsTable.id, sessionIdOf(token)),
          sql`(${sessionsTable.lastUsedAt} is null or ${sessionsTable.lastUsedAt} < now() - interval '1 minute')`,
        ),
      );
    return accountOf(row.account);
  }

  async signOut(token: string | undefined) {
    if (token === undefined) return;
    await this.db.delete(sessionsTable).where(eq(sessionsTable.id, sessionIdOf(token)));
  }
}
