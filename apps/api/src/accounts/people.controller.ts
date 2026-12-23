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
  Post,
  Query,
  Req,
  Res,
  SerializeOptions,
} from "@nestjs/common";
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
} from "@nestjs/swagger";
import {
  acceptInvitationSchema,
  accountSchema,
  createdInvitationSchema,
  createdPasswordResetSchema,
  invitationParams,
  invitationsSchema,
  invitationStateSchema,
  invitationToken,
  newInvitationSchema,
  newPasswordResetSchema,
  newRoleSchema,
  passwordResetStateSchema,
  peopleSchema,
  personParams,
  personSchema,
  resetPasswordSchema,
  securityLogQuerySchema,
  securityLogSchema,
} from "@repo/schemas";
import type { z } from "zod";

import { PasswordResetsService } from "#src/accounts/password-resets.service";
import { PeopleService } from "#src/accounts/people.service";
import { SecurityLog } from "#src/accounts/security-log";
import { agentOf, sessionCookie } from "#src/accounts/session-cookie";
import { AdminOnly, Open, type SignedInRequest } from "#src/accounts/signed-in.guard";

/** The people of the tool and their invitations (ADR 0039): the admins alone. */
@Controller()
export class PeopleController {
  constructor(
    @Inject(PeopleService) private readonly people: PeopleService,
    @Inject(PasswordResetsService) private readonly resets: PasswordResetsService,
    @Inject(SecurityLog) private readonly log: SecurityLog,
  ) {}

  @Get("people")
  @AdminOnly()
  @SerializeOptions({ schema: peopleSchema })
  @ApiOkResponse({ standardSchema: peopleSchema.meta({ id: "People" }) })
  @ApiForbiddenResponse({ description: "Only an admin" })
  async listPeople() {
    return { people: await this.people.list() };
  }

  /** Their role and their projects, at once: the next request of that person is read with them. */
  @Patch("people/:accountId")
  @AdminOnly()
  @SerializeOptions({ schema: personSchema })
  @ApiOkResponse({ standardSchema: personSchema.meta({ id: "Person" }) })
  @ApiConflictResponse({ description: "It would leave the tool with no admin" })
  @ApiNotFoundResponse({ description: "No such person, or a project that is gone" })
  setPersonRole(
    @Param({ schema: personParams }) { accountId }: z.output<typeof personParams>,
    @Body({ schema: newRoleSchema }) body: z.output<typeof newRoleSchema>,
    @Req() request: SignedInRequest,
  ) {
    return this.people.setRole(accountId, body, request.account);
  }

  @Post("people/:accountId/disable")
  @AdminOnly()
  @HttpCode(200)
  @SerializeOptions({ schema: personSchema })
  @ApiOkResponse({ standardSchema: personSchema })
  @ApiConflictResponse({ description: "Themselves, or the last admin" })
  disablePerson(
    @Param({ schema: personParams }) { accountId }: z.output<typeof personParams>,
    @Req() request: SignedInRequest,
  ) {
    return this.people.setDisabled(accountId, true, request.account!);
  }

  @Post("people/:accountId/enable")
  @AdminOnly()
  @HttpCode(200)
  @SerializeOptions({ schema: personSchema })
  @ApiOkResponse({ standardSchema: personSchema })
  enablePerson(
    @Param({ schema: personParams }) { accountId }: z.output<typeof personParams>,
    @Req() request: SignedInRequest,
  ) {
    return this.people.setDisabled(accountId, false, request.account!);
  }

  /** The admin role goes to them, and the caller steps down to developer, in one move. */
  @Post("people/:accountId/hand-over")
  @AdminOnly()
  @HttpCode(200)
  @SerializeOptions({ schema: personSchema })
  @ApiOkResponse({ standardSchema: personSchema })
  @ApiConflictResponse({ description: "Themselves, or an account that is disabled" })
  handOverAdmin(
    @Param({ schema: personParams }) { accountId }: z.output<typeof personParams>,
    @Req() request: SignedInRequest,
  ) {
    return this.people.handOver(accountId, request.account!);
  }

  /** The link is in the answer, once: only its hash is kept. */
  @Post("people/:accountId/password-reset")
  @AdminOnly()
  @SerializeOptions({ schema: createdPasswordResetSchema })
  @ApiCreatedResponse({ standardSchema: createdPasswordResetSchema })
  @ApiNotFoundResponse({ description: "No such person" })
  createPasswordReset(
    @Param({ schema: personParams }) { accountId }: z.output<typeof personParams>,
    @Body({ schema: newPasswordResetSchema }) { force }: z.output<typeof newPasswordResetSchema>,
    @Req() request: SignedInRequest,
  ) {
    return this.resets.create(accountId, request.account!.id, force);
  }

  @Get("people-security-log")
  @AdminOnly()
  @SerializeOptions({ schema: securityLogSchema })
  @ApiOkResponse({ standardSchema: securityLogSchema })
  async readSecurityLog(
    @Query({ schema: securityLogQuerySchema }) query: z.output<typeof securityLogQuerySchema>,
  ) {
    return this.log.read(undefined, query);
  }

  /** What the page of a reset link shows: open, as its owner cannot sign in. */
  @Get("session/password-resets/:token")
  @Open()
  @SerializeOptions({ schema: passwordResetStateSchema })
  @ApiOkResponse({ standardSchema: passwordResetStateSchema.meta({ id: "PasswordResetState" }) })
  @ApiNotFoundResponse({ description: "Unknown, used or ended" })
  readPasswordReset(
    @Param({ schema: invitationToken }) { token }: z.output<typeof invitationToken>,
  ) {
    return this.resets.read(token);
  }

  /** The new password, and the person signed in with it. */
  @Post("session/password-resets")
  @Open()
  @SerializeOptions({ schema: accountSchema })
  @ApiCreatedResponse({ standardSchema: accountSchema })
  @ApiNotFoundResponse({ description: "Unknown, used or ended" })
  async resetPassword(
    @Body({ schema: resetPasswordSchema }) body: z.output<typeof resetPasswordSchema>,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const { account, token } = await this.resets.use(body, agentOf(request));
    response.setHeader("Set-Cookie", sessionCookie(request, token));
    return account;
  }

  @Delete("people/:accountId")
  @AdminOnly()
  @HttpCode(204)
  @ApiNoContentResponse({ description: "Removed, and signed out everywhere" })
  @ApiConflictResponse({ description: "It would leave the tool with no admin" })
  async removePerson(
    @Param({ schema: personParams }) { accountId }: z.output<typeof personParams>,
    @Req() request: SignedInRequest,
  ) {
    await this.people.remove(accountId, request.account?.id);
  }

  @Get("invitations")
  @AdminOnly()
  @SerializeOptions({ schema: invitationsSchema })
  @ApiOkResponse({ standardSchema: invitationsSchema.meta({ id: "Invitations" }) })
  async listInvitations() {
    return { invitations: await this.people.pending() };
  }

  @Post("invitations")
  @AdminOnly()
  @SerializeOptions({ schema: createdInvitationSchema })
  @ApiCreatedResponse({ standardSchema: createdInvitationSchema.meta({ id: "CreatedInvitation" }) })
  @ApiNotFoundResponse({ description: "A project that is gone" })
  createInvitation(
    @Body({ schema: newInvitationSchema }) body: z.output<typeof newInvitationSchema>,
    @Req() request: SignedInRequest,
  ) {
    // The guard let an admin through: the account is there.
    return this.people.invite(request.account!, body);
  }

  @Delete("invitations/:invitationId")
  @AdminOnly()
  @HttpCode(204)
  @ApiNoContentResponse({ description: "Revoked" })
  @ApiNotFoundResponse({ description: "No such invitation" })
  async revokeInvitation(
    @Param({ schema: invitationParams }) { invitationId }: z.output<typeof invitationParams>,
    @Req() request: SignedInRequest,
  ) {
    await this.people.revoke(invitationId, request.account!);
  }

  /** What the page of an invitation shows: open, as its owner has no account yet. */
  @Get("session/invitations/:token")
  @Open()
  @SerializeOptions({ schema: invitationStateSchema })
  @ApiOkResponse({ standardSchema: invitationStateSchema.meta({ id: "InvitationState" }) })
  @ApiNotFoundResponse({ description: "Unknown, used or ended" })
  readInvitation(@Param({ schema: invitationToken }) { token }: z.output<typeof invitationToken>) {
    return this.people.previewOf(token);
  }

  /** The account of an invitation, signed in at once. */
  @Post("session/invitations")
  @Open()
  @SerializeOptions({ schema: accountSchema })
  @ApiCreatedResponse({ standardSchema: accountSchema })
  @ApiNotFoundResponse({ description: "Unknown, used or ended" })
  @ApiConflictResponse({ description: "An account has this email address already" })
  async acceptInvitation(
    @Body({ schema: acceptInvitationSchema }) body: z.output<typeof acceptInvitationSchema>,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const { account, token } = await this.people.accept(body, agentOf(request));
    response.setHeader("Set-Cookie", sessionCookie(request, token));
    return account;
  }
}
