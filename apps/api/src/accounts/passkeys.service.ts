import type { IncomingMessage } from "node:http";

import { Inject, Injectable } from "@nestjs/common";
import { accountsTable, type Db, githubIdentitiesTable, passkeysTable } from "@repo/db";
import type { Account, Passkey } from "@repo/schemas";
import {
  type AuthenticatorTransport,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { and, eq } from "drizzle-orm";

import { AccountsService, WrongSignIn } from "#src/accounts/accounts.service";
import { PasskeyChallenges } from "#src/accounts/passkey-challenges";
import { NO_PASSWORD } from "#src/accounts/passwords";
import { SecurityLog } from "#src/accounts/security-log";
import { agentOf } from "#src/accounts/session-cookie";
import { whereIs } from "#src/accounts/where-is";
import { DB } from "#src/database";
import { type ApiEnv, ENV } from "#src/env";
import { refuse } from "#src/refusals";

/** What a passkey is shown with by the browser and the manager that keeps it. */
const RP_NAME = "No:Code";

function toRow(row: typeof passkeysTable.$inferSelect): Passkey {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  };
}

/** The passkeys of the accounts (ADR 0039): to make one, and to sign in with one. */
@Injectable()
export class PasskeysService {
  private readonly challenges = new PasskeyChallenges();

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(SecurityLog) private readonly log: SecurityLog,
    @Inject(ENV) private readonly env: ApiEnv,
  ) {}

  /** Whether the server offers passkeys (`PASSKEYS=on`): off, nothing of them is shown or served. */
  enabled() {
    return this.env.PASSKEYS === "on";
  }

  async list(account: Account) {
    const rows = await this.db
      .select()
      .from(passkeysTable)
      .where(eq(passkeysTable.accountId, account.id))
      .orderBy(passkeysTable.createdAt);
    return rows.map(toRow);
  }

  /** What the authenticator needs to make a passkey; those the account has are left out. */
  async registrationOptions(account: Account, request: Pick<IncomingMessage, "headers">) {
    const where = whereIs(request);
    const known = await this.db
      .select({ id: passkeysTable.credentialId, transports: passkeysTable.transports })
      .from(passkeysTable)
      .where(eq(passkeysTable.accountId, account.id));
    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID: where.id,
      userName: account.email,
      userDisplayName: account.name,
      userID: new TextEncoder().encode(account.id),
      attestationType: "none",
      excludeCredentials: known.map((one) => ({
        id: one.id,
        transports: (one.transports ?? undefined) as AuthenticatorTransport[] | undefined,
      })),
      // A passkey the person picks at sign-in, with no address typed first.
      authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
    });
    return { challengeId: this.challenges.put(options.challenge, account.id), options };
  }

  async register(
    account: Account,
    request: Pick<IncomingMessage, "headers">,
    body: { challengeId: string; name: string; response: Record<string, unknown> },
  ) {
    const where = whereIs(request);
    const challenge = this.challenges.take(body.challengeId, account.id);
    if (challenge === undefined) {
      throw refuse.badRequest(
        "passkey_request_ended",
        "The request to make a passkey ended: ask again",
      );
    }
    const verified = await verifyRegistrationResponse({
      response: body.response as never,
      expectedChallenge: challenge,
      expectedOrigin: where.origin,
      expectedRPID: where.id,
      requireUserVerification: false,
    }).catch(() => undefined);
    if (!verified?.verified) {
      throw refuse.badRequest("passkey_unverified", "The passkey could not be verified");
    }
    const { credential } = verified.registrationInfo;
    const [row] = await this.db
      .insert(passkeysTable)
      .values({
        accountId: account.id,
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString("base64url"),
        counter: credential.counter,
        transports: credential.transports ?? null,
        name: body.name,
      })
      .onConflictDoNothing()
      .returning();
    if (!row) throw refuse.conflict("passkey_exists", "This passkey is already made");
    await this.log.note({
      accountId: account.id,
      email: account.email,
      kind: "passkey_added",
      userAgent: agentOf(request),
    });
    return toRow(row);
  }

  /**
   * Removes one of the account's passkeys. The last way in stays: an account with no password
   * (GitHub made it) and no GitHub account left cannot lose its last passkey (ADR 0061).
   */
  async remove(account: Account, passkeyId: string, userAgent: string | null = null) {
    const [owner] = await this.db
      .select({ passwordHash: accountsTable.passwordHash })
      .from(accountsTable)
      .where(eq(accountsTable.id, account.id));
    if (owner?.passwordHash === NO_PASSWORD) {
      const [github] = await this.db
        .select({ id: githubIdentitiesTable.id })
        .from(githubIdentitiesTable)
        .where(eq(githubIdentitiesTable.accountId, account.id));
      const mine = await this.db
        .select({ id: passkeysTable.id })
        .from(passkeysTable)
        .where(eq(passkeysTable.accountId, account.id));
      if (!github && mine.length === 1 && mine[0]!.id === passkeyId) {
        throw refuse.conflict(
          "last_sign_in_method",
          "This is the only way this account signs in: set a password first",
        );
      }
    }
    const deleted = await this.db
      .delete(passkeysTable)
      .where(and(eq(passkeysTable.id, passkeyId), eq(passkeysTable.accountId, account.id)))
      .returning({ id: passkeysTable.id });
    if (deleted.length === 0) return false;
    await this.log.note({
      accountId: account.id,
      email: account.email,
      kind: "passkey_removed",
      userAgent,
    });
    return true;
  }

  /** What the authenticator needs to sign in; no address is asked, it offers its passkeys. */
  async signInOptions(request: Pick<IncomingMessage, "headers">) {
    const where = whereIs(request);
    const options = await generateAuthenticationOptions({
      rpID: where.id,
      userVerification: "preferred",
    });
    return { challengeId: this.challenges.put(options.challenge), options };
  }

  /** The session a passkey opens, under the same one answer as a wrong password. */
  async signIn(
    request: Pick<IncomingMessage, "headers">,
    body: { challengeId: string; response: { id: string } & Record<string, unknown> },
  ) {
    const where = whereIs(request);
    const challenge = this.challenges.take(body.challengeId);
    if (challenge === undefined) throw new WrongSignIn();
    const [row] = await this.db
      .select()
      .from(passkeysTable)
      .where(eq(passkeysTable.credentialId, body.response.id));
    if (!row) throw new WrongSignIn();
    const verified = await verifyAuthenticationResponse({
      response: body.response as never,
      expectedChallenge: challenge,
      expectedOrigin: where.origin,
      expectedRPID: where.id,
      requireUserVerification: false,
      credential: {
        id: row.credentialId,
        publicKey: new Uint8Array(Buffer.from(row.publicKey, "base64url")),
        counter: row.counter,
        transports: (row.transports ?? undefined) as AuthenticatorTransport[] | undefined,
      },
    }).catch(() => undefined);
    if (!verified?.verified) throw new WrongSignIn();
    await this.db
      .update(passkeysTable)
      .set({ counter: verified.authenticationInfo.newCounter, lastUsedAt: new Date() })
      .where(eq(passkeysTable.id, row.id));
    const account = await this.accounts.accountById(row.accountId);
    if (!account) throw new WrongSignIn();
    return { account, token: await this.accounts.openSession(account.id, agentOf(request)) };
  }
}
