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
  invitationParams,
  invitationsSchema,
  invitationStateSchema,
  invitationToken,
  newInvitationSchema,
  newRoleSchema,
  peopleSchema,
  personParams,
  personSchema,
} from "@repo/schemas";
import type { z } from "zod";

import { PeopleService } from "#src/accounts/people.service";
import { sessionCookie } from "#src/accounts/session-cookie";
import { AdminOnly, Open, type SignedInRequest } from "#src/accounts/signed-in.guard";

/** The people of the tool and their invitations (ADR 0039): the admins alone. */
@Controller()
export class PeopleController {
  constructor(@Inject(PeopleService) private readonly people: PeopleService) {}

  @Get("people")
  @AdminOnly()
  @SerializeOptions({ schema: peopleSchema })
  @ApiOkResponse({ standardSchema: peopleSchema.meta({ id: "People" }) })
  @ApiForbiddenResponse({ description: "Only an admin" })
  async listPeople() {
    return { people: await this.people.list() };
  }

  /** Their role, at once: the next request of that person is read with the new one. */
  @Patch("people/:accountId")
  @AdminOnly()
  @SerializeOptions({ schema: personSchema })
  @ApiOkResponse({ standardSchema: personSchema.meta({ id: "Person" }) })
  @ApiConflictResponse({ description: "It would leave the tool with no admin" })
  setPersonRole(
    @Param({ schema: personParams }) { accountId }: z.output<typeof personParams>,
    @Body({ schema: newRoleSchema }) { role }: z.output<typeof newRoleSchema>,
  ) {
    return this.people.setRole(accountId, role);
  }

  @Delete("people/:accountId")
  @AdminOnly()
  @HttpCode(204)
  @ApiNoContentResponse({ description: "Removed, and signed out everywhere" })
  @ApiConflictResponse({ description: "It would leave the tool with no admin" })
  async removePerson(
    @Param({ schema: personParams }) { accountId }: z.output<typeof personParams>,
  ) {
    await this.people.remove(accountId);
  }

  @Get("invitations")
  @AdminOnly()
  @SerializeOptions({ schema: invitationsSchema })
  @ApiOkResponse({ standardSchema: invitationsSchema.meta({ id: "Invitations" }) })
  async listInvitations() {
    return { invitations: await this.people.pending() };
  }

  /** The link is in the answer, once: only its hash is kept. */
  @Post("invitations")
  @AdminOnly()
  @SerializeOptions({ schema: createdInvitationSchema })
  @ApiCreatedResponse({ standardSchema: createdInvitationSchema.meta({ id: "CreatedInvitation" }) })
  createInvitation(
    @Body({ schema: newInvitationSchema }) { role }: z.output<typeof newInvitationSchema>,
    @Req() request: SignedInRequest,
  ) {
    // The guard let an admin through: the account is there.
    return this.people.invite(request.account!, role);
  }

  @Delete("invitations/:invitationId")
  @AdminOnly()
  @HttpCode(204)
  @ApiNoContentResponse({ description: "Revoked" })
  @ApiNotFoundResponse({ description: "No such invitation" })
  async revokeInvitation(
    @Param({ schema: invitationParams }) { invitationId }: z.output<typeof invitationParams>,
  ) {
    await this.people.revoke(invitationId);
  }

  /** What the page of an invitation shows: open, as its owner has no account yet. */
  @Get("session/invitations/:token")
  @Open()
  @SerializeOptions({ schema: invitationStateSchema })
  @ApiOkResponse({ standardSchema: invitationStateSchema.meta({ id: "InvitationState" }) })
  @ApiNotFoundResponse({ description: "Unknown, used or ended" })
  readInvitation(@Param({ schema: invitationToken }) { token }: z.output<typeof invitationToken>) {
    return this.people.roleOf(token);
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
    const { account, token } = await this.people.accept(body);
    response.setHeader("Set-Cookie", sessionCookie(request, token));
    return account;
  }
}
