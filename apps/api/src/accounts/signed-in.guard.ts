import type { IncomingMessage } from "node:http";

import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Account } from "@repo/schemas";

import { AccountsService } from "#src/accounts/accounts.service";
import { sessionTokenOf } from "#src/accounts/session-cookie";

const OPEN = "accounts:open";

/** A route anyone reaches, signed in or not: the health, and those that sign in. */
export const Open = () => SetMetadata(OPEN, true);

/** The account a request is signed in with, which the guard puts on it. */
export type SignedInRequest = IncomingMessage & { account?: Account };

/**
 * Who the request is, from its cookie: a provider of its own, so that the tests of the other
 * routes sign every request in without an account in the database (`startApp`).
 */
@Injectable()
export class SessionReader {
  constructor(@Inject(AccountsService) private readonly accounts: AccountsService) {}

  /** The account of the request, `"none yet"` while the tool has no account, or undefined. */
  async read(request: Pick<IncomingMessage, "headers">): Promise<Account | "none yet" | undefined> {
    const account = await this.accounts.accountOf(sessionTokenOf(request));
    if (account) return account;
    return (await this.accounts.hasAccounts()) ? undefined : "none yet";
  }
}

/**
 * Every route asks a session (ADR 0039), but those marked `@Open()`. While the tool has no
 * account, none is asked: its first opening makes one, and an installation of before the accounts
 * keeps working until then.
 */
@Injectable()
export class SignedInGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SessionReader) private readonly sessions: SessionReader,
  ) {}

  async canActivate(context: ExecutionContext) {
    if (
      this.reflector.getAllAndOverride<boolean>(OPEN, [context.getHandler(), context.getClass()])
    ) {
      return true;
    }
    const request = context.switchToHttp().getRequest<SignedInRequest>();
    const who = await this.sessions.read(request);
    if (who === undefined) {
      throw new UnauthorizedException("Sign in first");
    }
    if (who !== "none yet") request.account = who;
    return true;
  }
}
