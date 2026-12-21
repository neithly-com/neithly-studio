import type { IncomingMessage } from "node:http";

import { Inject, Injectable } from "@nestjs/common";
import {
  accountsTable,
  type Db,
  githubIdentitiesTable,
  invitationsTable,
  passkeysTable,
} from "@repo/db";
import type { Role } from "@repo/schemas";
import { and, eq, gt, sql } from "drizzle-orm";

import { AccountsService } from "#src/accounts/accounts.service";
import { GithubClient, type GithubIdentity } from "#src/accounts/github-client";
import { GithubStates } from "#src/accounts/github-states";
import { invitationHashOf } from "#src/accounts/invitations";
import { sessionTokenOf } from "#src/accounts/session-cookie";
import { addressOf } from "#src/accounts/where-is";
import { DB } from "#src/database";
import { isUniqueViolation } from "#src/postgres-errors";
import { refuse } from "#src/refusals";

/** What an account made by GitHub has for a password: none, which no password matches. */
export const NO_PASSWORD = "none";

/** Where the console shows each end of the trip, and what it says (`?github=`). */
export type GithubResult =
  | "signed-in"
  | "linked"
  | "unknown"
  | "taken"
  | "no-email"
  | "email-taken"
  | "gone"
  | "refused";

/** Where the browser goes back to, and the session it comes back with. */
export type GithubEnd = { to: string; session?: string };

const redirectOf = (request: Pick<IncomingMessage, "headers">) =>
  `${addressOf(request)}/api/session/github/callback`;

/**
 * Signing in with GitHub (ADR 0039), with an OAuth App of the owner. A GitHub account is linked
 * to an account by its owner, from the preferences, or when it accepts an invitation with
 * GitHub; it never makes an account by itself, and an address that GitHub says does not link
 * anything.
 */
@Injectable()
export class GithubService {
  private readonly states = new GithubStates();

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(GithubClient) private readonly github: GithubClient,
  ) {}

  enabled() {
    return this.github.enabled();
  }

  /** The address of GitHub to send the browser to, and the state to keep in its cookie. */
  async start(
    request: Pick<IncomingMessage, "headers">,
    intent: "signin" | "link" | "invite",
    token: string | undefined,
  ) {
    if (intent === "link") {
      const account = await this.accounts.accountOf(sessionTokenOf(request));
      if (!account) return undefined;
      return this.begin(request, { intent, accountId: account.id });
    }
    if (intent === "invite") {
      if (!token) return undefined;
      return this.begin(request, { intent, token });
    }
    return this.begin(request, { intent });
  }

  private begin(
    request: Pick<IncomingMessage, "headers">,
    purpose: Parameters<GithubStates["put"]>[0],
  ) {
    const state = this.states.put(purpose);
    return { state, url: this.github.authorizeUrl(redirectOf(request), state) };
  }

  /** The end of the trip: what the code is worth, and what the purpose of the trip does with it. */
  async finish(
    request: Pick<IncomingMessage, "headers">,
    query: { code?: string; state?: string; error?: string },
    cookieState: string | undefined,
  ): Promise<GithubEnd> {
    // Taken first, whatever follows: a state serves once.
    const purpose = query.state ? this.states.take(query.state) : undefined;
    const back = (result: GithubResult, session?: string): GithubEnd => ({
      to: this.pathOf(purpose, result),
      session,
    });
    if (!purpose || query.state !== cookieState) return back("refused");
    if (!query.code || query.error) return back("refused");
    let who: GithubIdentity;
    try {
      who = await this.github.identityOf(query.code, redirectOf(request));
    } catch {
      return back("refused");
    }
    if (purpose.intent === "signin") return this.signIn(who, back);
    if (purpose.intent === "link") return this.link(purpose.accountId, who, back);
    return this.accept(purpose.token, who, back);
  }

  private pathOf(purpose: Parameters<GithubStates["put"]>[0] | undefined, result: GithubResult) {
    const base =
      purpose?.intent === "link"
        ? "/account"
        : purpose?.intent === "invite" && result !== "signed-in"
          ? `/invitations/${purpose.token}`
          : "/";
    return `${base}?github=${result}`;
  }

  private async signIn(who: GithubIdentity, back: (r: GithubResult, s?: string) => GithubEnd) {
    const [row] = await this.db
      .select()
      .from(githubIdentitiesTable)
      .where(eq(githubIdentitiesTable.githubId, who.id));
    if (!row) return back("unknown");
    await this.db
      .update(githubIdentitiesTable)
      .set({ login: who.login })
      .where(eq(githubIdentitiesTable.id, row.id));
    return back("signed-in", await this.accounts.openSession(row.accountId));
  }

  private async link(
    accountId: string,
    who: GithubIdentity,
    back: (r: GithubResult, s?: string) => GithubEnd,
  ) {
    try {
      await this.db.transaction(async (tx) => {
        // One GitHub account for an account: linking another replaces the first.
        await tx
          .delete(githubIdentitiesTable)
          .where(eq(githubIdentitiesTable.accountId, accountId));
        await tx
          .insert(githubIdentitiesTable)
          .values({ accountId, githubId: who.id, login: who.login });
      });
    } catch (error) {
      // Linked to another account already, or this account is gone.
      if (isUniqueViolation(error)) return back("taken");
      throw error;
    }
    return back("linked");
  }

  /** An invitation accepted with GitHub: the account takes its verified address, and no password. */
  private async accept(
    token: string,
    who: GithubIdentity,
    back: (r: GithubResult, s?: string) => GithubEnd,
  ) {
    if (!who.email) return back("no-email");
    try {
      const account = await this.db.transaction(async (tx) => {
        const [used] = await tx
          .delete(invitationsTable)
          .where(
            and(
              eq(invitationsTable.tokenHash, invitationHashOf(token)),
              gt(invitationsTable.expiresAt, sql`now()`),
            ),
          )
          .returning();
        if (!used) return undefined;
        const [row] = await tx
          .insert(accountsTable)
          .values({
            email: who.email!,
            name: who.name,
            passwordHash: NO_PASSWORD,
            role: used.role as Role,
          })
          .returning();
        await tx
          .insert(githubIdentitiesTable)
          .values({ accountId: row!.id, githubId: who.id, login: who.login });
        return row!;
      });
      if (!account) return back("gone");
      return back("signed-in", await this.accounts.openSession(account.id));
    } catch (error) {
      // The transaction rolled back: the link is still good for another address.
      if (isUniqueViolation(error, "accounts_email_index")) return back("email-taken");
      if (isUniqueViolation(error)) return back("taken");
      throw error;
    }
  }

  async linked(accountId: string) {
    const [row] = await this.db
      .select({ login: githubIdentitiesTable.login })
      .from(githubIdentitiesTable)
      .where(eq(githubIdentitiesTable.accountId, accountId));
    return { login: row?.login ?? null };
  }

  /**
   * Unlinks. An account that GitHub made has no password: unlinking it leaves it a passkey, or
   * nothing, which locks its owner out, so it is refused.
   */
  async unlink(accountId: string) {
    const [account] = await this.db
      .select({ passwordHash: accountsTable.passwordHash })
      .from(accountsTable)
      .where(eq(accountsTable.id, accountId));
    if (account?.passwordHash === NO_PASSWORD) {
      const [passkey] = await this.db
        .select({ id: passkeysTable.id })
        .from(passkeysTable)
        .where(eq(passkeysTable.accountId, accountId))
        .limit(1);
      if (!passkey) {
        throw refuse.conflict(
          "no_password_to_unlink",
          "This account has no password: make a passkey before unlinking GitHub",
        );
      }
    }
    await this.db
      .delete(githubIdentitiesTable)
      .where(eq(githubIdentitiesTable.accountId, accountId));
  }
}
