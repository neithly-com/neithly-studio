import type { IncomingMessage, ServerResponse } from "node:http";

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  Res,
  SerializeOptions,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import {
  type Account,
  accountSchema,
  passkeyOptionsSchema,
  passkeyParams,
  passkeySchema,
  passkeySignInSchema,
  passkeysSchema,
  registerPasskeySchema,
} from "@repo/schemas";
import type { z } from "zod";

import { PasskeysService } from "#src/accounts/passkeys.service";
import { agentOf, sessionCookie } from "#src/accounts/session-cookie";
import { ForReaders, NoKeys, Open, type SignedInRequest } from "#src/accounts/signed-in.guard";
import { refuse } from "#src/refusals";

/** The account the guard signed the request in with: before the first account, none. */
function accountOf(request: SignedInRequest): Account {
  if (!request.account) throw refuse.unauthorized("sign_in_first", "Sign in first");
  return request.account;
}

/**
 * The passkeys (ADR 0039). Signing in with one is open, as one comes here to sign in; making,
 * listing and removing one is for the person signed in, whatever their role: it is their own.
 */
@Controller()
export class PasskeysController {
  constructor(@Inject(PasskeysService) private readonly passkeys: PasskeysService) {}

  @Post("session/passkeys/options")
  @Open()
  @HttpCode(200)
  @SerializeOptions({ schema: passkeyOptionsSchema })
  @ApiOkResponse({ standardSchema: passkeyOptionsSchema.meta({ id: "PasskeyOptions" }) })
  async startPasskeySignIn(@Req() request: IncomingMessage) {
    return this.passkeys.signInOptions(request);
  }

  @Post("session/passkeys")
  @Open()
  @SerializeOptions({ schema: accountSchema })
  @ApiCreatedResponse({ standardSchema: accountSchema })
  @ApiUnauthorizedResponse({ description: "The passkey is not known, or did not verify" })
  async signInWithPasskey(
    @Body({ schema: passkeySignInSchema }) body: z.output<typeof passkeySignInSchema>,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const { account, token } = await this.passkeys.signIn(request, body);
    response.setHeader("Set-Cookie", sessionCookie(request, token));
    return account;
  }

  @Get("account/passkeys")
  @ForReaders()
  @SerializeOptions({ schema: passkeysSchema })
  @ApiOkResponse({ standardSchema: passkeysSchema.meta({ id: "Passkeys" }) })
  async listPasskeys(@Req() request: SignedInRequest) {
    return { passkeys: await this.passkeys.list(accountOf(request)) };
  }

  @Post("account/passkeys/options")
  @ForReaders()
  @NoKeys()
  @HttpCode(200)
  @SerializeOptions({ schema: passkeyOptionsSchema })
  @ApiOkResponse({ standardSchema: passkeyOptionsSchema })
  async startPasskey(@Req() request: SignedInRequest) {
    return this.passkeys.registrationOptions(accountOf(request), request);
  }

  @Post("account/passkeys")
  @ForReaders()
  @NoKeys()
  @SerializeOptions({ schema: passkeySchema })
  @ApiCreatedResponse({ standardSchema: passkeySchema.meta({ id: "Passkey" }) })
  @ApiBadRequestResponse({ description: "The passkey did not verify, or its request ended" })
  async addPasskey(
    @Body({ schema: registerPasskeySchema }) body: z.output<typeof registerPasskeySchema>,
    @Req() request: SignedInRequest,
  ) {
    return this.passkeys.register(accountOf(request), request, body);
  }

  @Delete("account/passkeys/:passkeyId")
  @ForReaders()
  @NoKeys()
  @HttpCode(204)
  @ApiNoContentResponse({ description: "The passkey is removed" })
  @ApiNotFoundResponse({ description: "The account has no such passkey" })
  async removePasskey(
    @Param({ schema: passkeyParams }) { passkeyId }: z.output<typeof passkeyParams>,
    @Req() request: SignedInRequest,
  ) {
    if (!(await this.passkeys.remove(accountOf(request), passkeyId, agentOf(request)))) {
      throw refuse.notFound("no_such_passkey", "No such passkey");
    }
  }
}
