import { Body, Controller, Inject, Param, Req, UseFilters } from "@nestjs/common";
import { ApiFailedDependencyResponse, ApiParam, ApiTags } from "@nestjs/swagger";
import {
  adminPersonAccessSchema,
  type ChangePersonAccess,
  changePersonAccessSchema,
  type EnvironmentParams,
  environmentErrorSchema,
  environmentParamsSchema,
} from "@repo/schemas";

import { type SignedInRequest, signedInAccount } from "#src/accounts/signed-in.guard";
import { EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { PeopleAccessService } from "#src/projects/environments/people/people-access.service";
import { Route } from "#src/routes/route";

@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter)
@Controller("projects/:projectId/environments/:environmentId/people")
export class PeopleAccessController {
  constructor(@Inject(PeopleAccessService) private readonly people: PeopleAccessService) {}

  /**
   * « Modifier l'accès »: the role of a person who signs in to the applications, and whether they
   * are blocked (revision 26, ADR 0069), in a protected environment too.
   */
  @Route.patch(undefined, {
    access: "admin",
    returns: { schema: adminPersonAccessSchema, id: "PersonAccess" },
    errors: {
      400: "Nothing to change, or a role the project does not have",
      403: "Only an admin, signed in without an API key",
      404: "No such project or environment, or no such person in it",
      409: "Local, whose rows are written from the browser",
    },
  })
  @ApiParam({ name: "projectId", required: true, schema: { type: "string", format: "uuid" } })
  @ApiParam({ name: "environmentId", required: true, schema: { type: "string", format: "uuid" } })
  @ApiFailedDependencyResponse({
    description:
      "The environment does not answer, refuses the key, answers otherwise, or has no one who signs in (outdated)",
    standardSchema: environmentErrorSchema.meta({ id: "EnvironmentError" }),
  })
  changePersonAccess(
    @Param({ schema: environmentParamsSchema }) params: EnvironmentParams,
    @Body({ schema: changePersonAccessSchema }) body: ChangePersonAccess,
    @Req() request: SignedInRequest,
  ) {
    return this.people.change(params, body, {
      by: signedInAccount(request),
      userAgent: request.headers["user-agent"],
    });
  }
}
