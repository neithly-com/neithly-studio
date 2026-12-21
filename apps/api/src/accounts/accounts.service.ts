import { createHash, randomBytes } from "node:crypto";

import { HttpException, Inject, Injectable } from "@nestjs/common";
import { accountsTable, type Db, sessionsTable } from "@repo/db";
import type { Account, firstAccountSchema, Role, signInSchema } from "@repo/schemas";
import { and, eq, gt, lte, sql } from "drizzle-orm";
import type { z } from "zod";

import { hashPassword, noAccountHashOf, verifyPassword } from "#src/accounts/passwords";
import { SESSION_DAYS } from "#src/accounts/session-cookie";
import { SignInLimit } from "#src/accounts/sign-in-limit";
import { DB } from "#src/database";
import { refuse } from "#src/refusals";

function accountOf(row: typeof accountsTable.$inferSelect): Account {
  return { id: row.id, email: row.email, name: row.name, role: row.role as Role };
}

/** What the table keeps of a token: its SHA-256, so that a copy of the table opens nothing. */
function sessionIdOf(token: string) {
  return createHash("sha256").update(token).digest("hex");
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

  constructor(@Inject(DB) private readonly db: Db) {}

  async hasAccounts() {
    const [row] = await this.db.select({ id: accountsTable.id }).from(accountsTable).limit(1);
    return row !== undefined;
  }

  async openSession(accountId: string) {
    const token = randomBytes(32).toString("base64url");
    await this.db.insert(sessionsTable).values({
      id: sessionIdOf(token),
      accountId,
      expiresAt: new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000),
    });
    // Each sign-in is a good moment to forget the sessions that ended.
    await this.db.delete(sessionsTable).where(lte(sessionsTable.expiresAt, sql`now()`));
    return token;
  }

  /**
   * The first account, an admin, and its session. Under a lock, so that of two people who open
   * the tool at once, one makes it and the other gets 409.
   */
  async createFirst(body: z.output<typeof firstAccountSchema>) {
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
    return { account, token: await this.openSession(account.id) };
  }

  async signIn({ email, password }: z.output<typeof signInSchema>) {
    const wait = this.limit.waitFor(email);
    if (wait > 0) {
      throw refuse.tooMany(
        "too_many_sign_ins",
        `Too many failed sign-ins: try again in ${Math.ceil(wait / 60_000)} minutes`,
        { minutes: Math.ceil(wait / 60_000) },
      );
    }
    const [row] = await this.db.select().from(accountsTable).where(eq(accountsTable.email, email));
    const right = await verifyPassword(password, row?.passwordHash ?? (await noAccountHashOf()));
    if (!row || !right) {
      this.limit.failed(email);
      throw new WrongSignIn();
    }
    this.limit.succeeded(email);
    return { account: accountOf(row), token: await this.openSession(row.id) };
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
        and(eq(sessionsTable.id, sessionIdOf(token)), gt(sessionsTable.expiresAt, sql`now()`)),
      );
    return row ? accountOf(row.account) : undefined;
  }

  async signOut(token: string | undefined) {
    if (token === undefined) return;
    await this.db.delete(sessionsTable).where(eq(sessionsTable.id, sessionIdOf(token)));
  }
}
