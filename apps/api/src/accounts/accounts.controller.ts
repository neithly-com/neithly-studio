import type { IncomingMessage, ServerResponse } from "node:http";

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  SerializeOptions,
} from "@nestjs/common";
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { accountSchema, firstAccountSchema, signInSchema, sessionStateSchema } from "@repo/schemas";
import type { z } from "zod";

import { AccountsService } from "#src/accounts/accounts.service";
import { ApiKeysService } from "#src/accounts/api-keys.service";
import { deviceCookie, isKnownDevice } from "#src/accounts/known-device";
import {
  agentOf,
  clearedSessionCookie,
  sessionCookie,
  sessionTokenOf,
} from "#src/accounts/session-cookie";
import { clientOf } from "#src/accounts/sign-in-limit";
import { keyOf, Open } from "#src/accounts/signed-in.guard";

/** The session of the browser (ADR 0039): open to all, as one comes here to sign in. */
@Controller("session")
@Open()
export class AccountsController {
  constructor(
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(ApiKeysService) private readonly keys: ApiKeysService,
  ) {}

  /**
   * Whether the tool has accounts, and the one the browser is signed in with, or the one an API
   * key (`Authorization: Bearer`) stands for (ADR 0051).
   */
  @Get()
  @SerializeOptions({ schema: sessionStateSchema })
  @ApiOkResponse({ standardSchema: sessionStateSchema.meta({ id: "SessionState" }) })
  async readSession(@Req() request: IncomingMessage) {
    const key = keyOf(request);
    const account =
      key === undefined
        ? await this.accounts.accountOf(sessionTokenOf(request))
        : await this.keys.accountOf(key);
    return {
      accounts: account !== undefined || (await this.accounts.hasAccounts()),
      account: account ?? null,
    };
  }

  /** The first account of the tool, an admin, signed in at once. */
  @Post("first-account")
  @SerializeOptions({ schema: accountSchema })
  @ApiCreatedResponse({ standardSchema: accountSchema.meta({ id: "Account" }) })
  @ApiConflictResponse({ description: "The tool has an account already" })
  async createFirstAccount(
    @Body({ schema: firstAccountSchema }) body: z.output<typeof firstAccountSchema>,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const { account, token } = await this.accounts.createFirst(body, agentOf(request));
    response.setHeader("Set-Cookie", sessionCookie(request, token));
    return account;
  }

  @Post()
  @SerializeOptions({ schema: accountSchema })
  @ApiCreatedResponse({ standardSchema: accountSchema })
  @ApiUnauthorizedResponse({ description: "Wrong email or password" })
  @ApiTooManyRequestsResponse({ description: "Too many failed sign-ins of this address" })
  async signIn(
    @Body({ schema: signInSchema }) body: z.output<typeof signInSchema>,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const { account, token, device } = await this.accounts.signIn(
      body,
      agentOf(request),
      clientOf(request),
      (candidate) => isKnownDevice(request, candidate),
    );
    response.setHeader("Set-Cookie", [
      sessionCookie(request, token),
      deviceCookie(request, device),
    ]);
    return account;
  }

  @Delete()
  @HttpCode(204)
  @ApiNoContentResponse({ description: "Signed out, if it was signed in" })
  async signOut(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    await this.accounts.signOut(sessionTokenOf(request));
    response.setHeader("Set-Cookie", clearedSessionCookie(request));
  }
}
