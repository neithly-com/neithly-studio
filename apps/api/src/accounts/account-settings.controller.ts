import type { IncomingMessage, ServerResponse } from "node:http";

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Put,
  Req,
  Res,
  SerializeOptions,
} from "@nestjs/common";
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTooManyRequestsResponse,
} from "@nestjs/swagger";
import {
  accountSchema,
  avatarParams,
  avatarSchema,
  changeEmailSchema,
  changePasswordSchema,
  deleteAccountSchema,
  profileSchema,
  securityLogSchema,
  sessionInfoParams,
  sessionsSchema,
} from "@repo/schemas";
import type { z } from "zod";

import { AccountSettingsService } from "#src/accounts/account-settings.service";
import { AvatarsService } from "#src/accounts/avatars.service";
import { SecurityLog } from "#src/accounts/security-log";
import { agentOf, clearedSessionCookie, sessionTokenOf } from "#src/accounts/session-cookie";
import { ForReaders, NoKeys, type SignedInRequest } from "#src/accounts/signed-in.guard";
import { refuse } from "#src/refusals";

/** A person reads their own log whole, as before: the newest hundred. */
const OWN_LOG_PAGE = 100;

function ownerOf(request: SignedInRequest) {
  if (!request.account) throw refuse.unauthorized("sign_in_first", "Sign in first");
  return request.account;
}

/**
 * What a person does to their own account (ADR 0061), whatever their role: it is theirs. None of
 * it is for an API key, which a leak must not turn into the account itself.
 */
@Controller()
export class AccountSettingsController {
  constructor(
    @Inject(AccountSettingsService) private readonly settings: AccountSettingsService,
    @Inject(AvatarsService) private readonly avatars: AvatarsService,
    @Inject(SecurityLog) private readonly log: SecurityLog,
  ) {}

  @Patch("account")
  @ForReaders()
  @NoKeys()
  @SerializeOptions({ schema: accountSchema })
  @ApiOkResponse({ standardSchema: accountSchema })
  updateProfile(
    @Body({ schema: profileSchema }) { name }: z.output<typeof profileSchema>,
    @Req() request: SignedInRequest,
  ) {
    return this.settings.rename(ownerOf(request), name, agentOf(request));
  }

  /** The other sessions are closed: someone else who had the account is out. */
  @Put("account/password")
  @ForReaders()
  @NoKeys()
  @HttpCode(204)
  @ApiNoContentResponse({ description: "The password is changed, the other sessions closed" })
  @ApiForbiddenResponse({ description: "The current password is wrong" })
  @ApiTooManyRequestsResponse({ description: "Too many wrong current passwords" })
  async changePassword(
    @Body({ schema: changePasswordSchema }) body: z.output<typeof changePasswordSchema>,
    @Req() request: SignedInRequest,
  ) {
    await this.settings.changePassword(
      ownerOf(request),
      sessionTokenOf(request),
      body,
      agentOf(request),
    );
  }

  @Put("account/email")
  @ForReaders()
  @NoKeys()
  @SerializeOptions({ schema: accountSchema })
  @ApiOkResponse({ standardSchema: accountSchema })
  @ApiConflictResponse({ description: "An account has this email address already" })
  changeEmail(
    @Body({ schema: changeEmailSchema }) body: z.output<typeof changeEmailSchema>,
    @Req() request: SignedInRequest,
  ) {
    return this.settings.changeEmail(ownerOf(request), body, agentOf(request));
  }

  @Get("account/sessions")
  @ForReaders()
  @NoKeys()
  @SerializeOptions({ schema: sessionsSchema })
  @ApiOkResponse({ standardSchema: sessionsSchema.meta({ id: "OpenSessions" }) })
  async listOpenSessions(@Req() request: SignedInRequest) {
    return { sessions: await this.settings.sessions(ownerOf(request), sessionTokenOf(request)) };
  }

  /** Signs out every device, this one too. */
  @Delete("account/sessions")
  @ForReaders()
  @NoKeys()
  @HttpCode(204)
  @ApiNoContentResponse({ description: "Every session is closed" })
  async closeAllSessions(
    @Req() request: SignedInRequest,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    await this.settings.closeAllSessions(ownerOf(request), agentOf(request));
    response.setHeader("Set-Cookie", clearedSessionCookie(request));
  }

  @Delete("account/sessions/:sessionId")
  @ForReaders()
  @NoKeys()
  @HttpCode(204)
  @ApiNoContentResponse({ description: "The session is closed" })
  @ApiNotFoundResponse({ description: "The account has no such session" })
  async closeOpenSession(
    @Param({ schema: sessionInfoParams }) { sessionId }: z.output<typeof sessionInfoParams>,
    @Req() request: SignedInRequest,
  ) {
    if (!(await this.settings.closeSession(ownerOf(request), sessionId, agentOf(request)))) {
      throw refuse.notFound("no_such_session", "No such session");
    }
  }

  @Get("account/security-log")
  @ForReaders()
  @SerializeOptions({ schema: securityLogSchema })
  @ApiOkResponse({ standardSchema: securityLogSchema.meta({ id: "SecurityLog" }) })
  async readOwnSecurityLog(@Req() request: SignedInRequest) {
    return this.log.read(ownerOf(request).id, {}, OWN_LOG_PAGE);
  }

  @Delete("account")
  @ForReaders()
  @NoKeys()
  @HttpCode(204)
  @ApiNoContentResponse({ description: "The account is deleted, with its sessions and keys" })
  @ApiConflictResponse({ description: "It is the last admin" })
  async deleteOwnAccount(
    @Body({ schema: deleteAccountSchema }) body: z.output<typeof deleteAccountSchema>,
    @Req() request: SignedInRequest,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    await this.settings.remove(ownerOf(request), body);
    response.setHeader("Set-Cookie", clearedSessionCookie(request));
  }

  @Put("account/avatar")
  @ForReaders()
  @NoKeys()
  @SerializeOptions({ schema: accountSchema })
  @ApiOkResponse({ standardSchema: accountSchema })
  setAvatar(
    @Body({ schema: avatarSchema }) body: z.output<typeof avatarSchema>,
    @Req() request: SignedInRequest,
  ) {
    return this.avatars.set(ownerOf(request).id, body);
  }

  @Delete("account/avatar")
  @ForReaders()
  @NoKeys()
  @SerializeOptions({ schema: accountSchema })
  @ApiOkResponse({ standardSchema: accountSchema })
  removeAvatar(@Req() request: SignedInRequest) {
    return this.avatars.remove(ownerOf(request).id);
  }

  /** An image, to an `<img>`: whoever is signed in sees everyone's, as the people list does. */
  @Get("avatars/:accountId")
  @ApiOkResponse({ description: "The image (or a redirect to GitHub's)" })
  @ApiNotFoundResponse({ description: "No image: the console draws the initials" })
  async readAvatar(
    @Param({ schema: avatarParams }) { accountId }: z.output<typeof avatarParams>,
    @Req() _request: IncomingMessage,
    @Res() response: ServerResponse,
  ) {
    const avatar = await this.avatars.read(accountId);
    if (!avatar) throw refuse.notFound("no_such_avatar", "No image");
    if (avatar.kind === "redirect") {
      response.writeHead(302, { location: avatar.url, "cache-control": "private, max-age=3600" });
    } else {
      response.writeHead(200, {
        "content-type": avatar.contentType,
        "content-length": avatar.data.length,
        // The address holds the version: a new image is a new address.
        "cache-control": "private, max-age=31536000, immutable",
        "x-content-type-options": "nosniff",
      });
      response.write(avatar.data);
    }
    response.end();
  }
}
