import type { IncomingMessage } from "node:http";

import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Account } from "@repo/schemas";
import { z } from "zod";

import { AccountsService } from "#src/accounts/accounts.service";
import { ApiKeysService, type KeyAccount } from "#src/accounts/api-keys.service";
import { ProjectAccess } from "#src/accounts/project-access";
import { sessionTokenOf } from "#src/accounts/session-cookie";
import { missing, refuse } from "#src/refusals";

const OPEN = "accounts:open";
const ADMIN = "accounts:admin";
const ADMIN_ROLE = "accounts:admin-role";
const READERS = "accounts:readers";
const NO_KEYS = "accounts:no-keys";

/**
 * A route anyone reaches, signed in or not: the health, and those that sign in. Before the first
 * account, these are the only routes that answer (ADR 0088): a new route is closed unless it says so.
 */
export const Open = () => SetMetadata(OPEN, true);

/** A route of the admins alone: the people and their invitations. */
export const AdminOnly = () => SetMetadata(ADMIN, true);

/**
 * A route that asks the role of an admin, and nothing more (making a project, ADR 0066): unlike
 * `@AdminOnly()`, an admin's API key may call it.
 */
export const AdminRole = () => SetMetadata(ADMIN_ROLE, true);

/**
 * A route that changes how one signs in (password, address, sessions, passkeys, GitHub): not for
 * an API key, so that a leaked key cannot take its account over (ADR 0061).
 */
export const NoKeys = () => SetMetadata(NO_KEYS, true);

/**
 * A route that only reads, though it is a POST (a search asks a body): a reader may call it. The
 * guard lets a reader through the safe methods alone otherwise.
 */
export const ForReaders = () => SetMetadata(READERS, true);

const projectParams = z.object({ projectId: z.uuid() });

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** The account a request is signed in with, which the guard puts on it. */
export type SignedInRequest = IncomingMessage & {
  account?: Account;
  /** The request came with an API key (ADR 0051), not a session. */
  viaKey?: boolean;
  /** The name of that key, as its account gave it. */
  keyName?: string;
};

/** The account the guard signed the request in with: before the first account, none. */
export function signedInAccount(request: SignedInRequest): Account {
  if (!request.account) throw refuse.unauthorized("sign_in_first", "Sign in first");
  return request.account;
}

/** The API key a request carries in `Authorization: Bearer <key>`, if any. */
export function keyOf(request: Pick<IncomingMessage, "headers">) {
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.authorization ?? "");
  return match?.[1];
}

/**
 * Who the request is, from its cookie: a provider of its own, so that the tests of the other
 * routes sign every request in without an account in the database (`startApp`).
 */
@Injectable()
export class SessionReader {
  constructor(
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(ApiKeysService) private readonly keys: ApiKeysService,
  ) {}

  /**
   * The account of the request, `"none yet"` while the tool has no account, or undefined. A key
   * is read before a cookie, and a key that opens nothing is no session either: a revoked key is
   * refused, not quietly replaced by a cookie.
   */
  async read(
    request: Pick<IncomingMessage, "headers">,
  ): Promise<Account | KeyAccount | "none yet" | undefined> {
    const key = keyOf(request);
    if (key !== undefined) return this.keys.accountOf(key);
    const account = await this.accounts.accountOf(sessionTokenOf(request));
    if (account) return account;
    return (await this.accounts.hasAccounts()) ? undefined : "none yet";
  }
}

/**
 * Every route asks a session (ADR 0039), but those marked `@Open()`, and that holds before the
 * first account too (ADR 0088): the screen that makes it needs only the routes marked `@Open()`.
 * Then the role decides: a reader reads (the safe methods, and the
 * routes marked `@ForReaders()`), a developer does all but `@AdminOnly()`, an admin does all.
 *
 * Last, the project: a route whose path holds `:projectId` answers, to an account that does not
 * reach it, the 404 of a project that does not exist (ADR 0066). It is asked here, from the name of
 * the parameter, so that no controller has to think of it.
 */
@Injectable()
export class SignedInGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SessionReader) private readonly sessions: SessionReader,
    @Inject(ProjectAccess) private readonly access: ProjectAccess,
  ) {}

  async canActivate(context: ExecutionContext) {
    const where = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(OPEN, where)) {
      return true;
    }
    const request = context
      .switchToHttp()
      .getRequest<SignedInRequest & { method: string; params: Record<string, string> }>();
    const who = await this.sessions.read(request);
    if (who === undefined) {
      throw refuse.unauthorized("sign_in_first", "Sign in first");
    }
    // Nothing but the `@Open()` routes answers before the first account (ADR 0088).
    if (who === "none yet") throw refuse.unauthorized("sign_in_first", "Sign in first");
    const admin = this.reflector.getAllAndOverride<boolean>(ADMIN, where);
    request.account = who;
    request.viaKey = "viaKey" in who;
    if ("viaKey" in who) request.keyName = who.keyName;
    if (request.viaKey && this.reflector.getAllAndOverride<boolean>(NO_KEYS, where)) {
      throw refuse.forbidden("api_key_cannot_do_this", "An API key cannot do this");
    }
    if (admin && request.viaKey) {
      // The people and their invitations are not for a key: a leaked key must not grow its reach.
      throw refuse.forbidden("api_key_cannot_do_this", "An API key cannot do this");
    }
    if (admin && who.role !== "admin") {
      // A route of a project they do not reach says no more than the others do of it.
      await this.checkProject(who, request.params);
      throw refuse.forbidden("admin_only", "Only an admin may do this");
    }
    if (
      who.role === "reader" &&
      !SAFE_METHODS.has(request.method) &&
      !this.reflector.getAllAndOverride<boolean>(READERS, where)
    ) {
      throw refuse.forbidden("reader_read_only", "A reader may only read");
    }
    // After the reader, who is told the same as for any other write.
    if (who.role !== "admin" && this.reflector.getAllAndOverride<boolean>(ADMIN_ROLE, where)) {
      // A route of a project they do not reach says no more than the others do of it.
      await this.checkProject(who, request.params);
      throw refuse.forbidden("admin_only", "Only an admin may do this");
    }
    await this.checkProject(who, request.params);
    return true;
  }

  /** An id that cannot be one is left to the validation of the route, which answers 400. */
  private async checkProject(who: Account, params: Record<string, string>) {
    const project = projectParams.safeParse(params);
    if (project.success && !(await this.access.reaches(who, project.data.projectId))) {
      throw missing("project");
    }
  }
}
