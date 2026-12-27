import { Body, Controller, Inject, Param, Patch, Req, UseFilters } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiFailedDependencyResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";
import {
  adminPersonAccessSchema,
  changePersonAccessSchema,
  environmentErrorSchema,
} from "@repo/schemas";
import { z } from "zod";

import { AdminOnly, type SignedInRequest, signedInAccount } from "#src/accounts/signed-in.guard";
import { EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { PeopleAccessService } from "#src/projects/environments/people/people-access.service";

const environmentParams = z.object({ projectId: z.uuid(), environmentId: z.uuid() });

@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter)
@Controller("projects/:projectId/environments/:environmentId/people")
export class PeopleAccessController {
  constructor(@Inject(PeopleAccessService) private readonly people: PeopleAccessService) {}

  /**
   * « Modifier l'accès »: the role of a person who signs in to the applications, and whether they
   * are blocked (revision 26, ADR 0069), in a protected environment too.
   */
  @Patch()
  @AdminOnly()
  @ApiParam({ name: "projectId", required: true, schema: { type: "string", format: "uuid" } })
  @ApiParam({ name: "environmentId", required: true, schema: { type: "string", format: "uuid" } })
  @ApiOkResponse({ standardSchema: adminPersonAccessSchema.meta({ id: "PersonAccess" }) })
  @ApiBadRequestResponse({ description: "Nothing to change, or a role the project does not have" })
  @ApiForbiddenResponse({ description: "Only an admin, signed in without an API key" })
  @ApiNotFoundResponse({ description: "No such project or environment, or no such person in it" })
  @ApiConflictResponse({ description: "Local, whose rows are written from the browser" })
  @ApiFailedDependencyResponse({
    description:
      "The environment does not answer, refuses the key, answers otherwise, or has no one who signs in (outdated)",
    standardSchema: environmentErrorSchema.meta({ id: "EnvironmentError" }),
  })
  changePersonAccess(
    @Param({ schema: environmentParams }) params: z.output<typeof environmentParams>,
    @Body({ schema: changePersonAccessSchema }) body: z.output<typeof changePersonAccessSchema>,
    @Req() request: SignedInRequest,
  ) {
    return this.people.change(params, body, {
      by: signedInAccount(request),
      userAgent: request.headers["user-agent"],
    });
  }
}
