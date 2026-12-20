import type { IncomingMessage } from "node:http";

import { BadRequestException, HttpException, Inject, Injectable } from "@nestjs/common";
import { type Db, passkeysTable } from "@repo/db";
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
import { DB } from "#src/database";

/** What a passkey is shown with by the browser and the manager that keeps it. */
const RP_NAME = "No:Code";

/**
 * Where the browser is, which is what a passkey is bound to (its relying party): the tool has no
 * address of its own to configure, it is reached at the one the request came to (its `Host`, which
 * `ALLOWED_HOSTS` already vets, and `X-Forwarded-Proto` that Caddy sets). A request from a page of another origin is refused: a
 * passkey made for a look-alike address is not the tool's.
 */
function whereIs(request: Pick<IncomingMessage, "headers">) {
  const { headers } = request;
  const host = headers.host ?? "";
  const proto = headers["x-forwarded-proto"] === "https" ? "https" : "http";
  const origin = `${proto}://${host}`;
  if (host === "" || headers.origin !== origin) {
    throw new BadRequestException("Passkeys need the page of the tool: its origin did not match");
  }
  return { origin, id: new URL(origin).hostname };
}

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
  ) {}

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
      throw new BadRequestException("The request to make a passkey ended: ask again");
    }
    const verified = await verifyRegistrationResponse({
      response: body.response as never,
      expectedChallenge: challenge,
      expectedOrigin: where.origin,
      expectedRPID: where.id,
      requireUserVerification: false,
    }).catch(() => undefined);
    if (!verified?.verified) {
      throw new BadRequestException("The passkey could not be verified");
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
    if (!row) throw new BadRequestException("This passkey is already made");
    return toRow(row);
  }

  async remove(account: Account, passkeyId: string) {
    const deleted = await this.db
      .delete(passkeysTable)
      .where(and(eq(passkeysTable.id, passkeyId), eq(passkeysTable.accountId, account.id)))
      .returning({ id: passkeysTable.id });
    return deleted.length > 0;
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
    if (!account) throw new HttpException("Wrong email or password", 401);
    return { account, token: await this.accounts.openSession(account.id) };
  }
}
