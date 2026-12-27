import { Body, Controller, Inject, Param, Query, Req, UseFilters } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  type Account,
  type ActOnPerson,
  actOnPersonSchema,
  personActionDoneSchema,
  personExtensionsQuerySchema,
  personExtensionsSchema,
} from "@repo/schemas";
import { z } from "zod";

import { type SignedInRequest, signedInAccount } from "#src/accounts/signed-in.guard";
import { EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { OnAnEnvironment } from "#src/projects/environments/on-an-environment";
import { PersonExtensionsService } from "#src/projects/environments/people/person-extensions.service";
import { Owner, Route } from "#src/routes/route";

const environmentParams = z.object({ projectId: z.uuid(), environmentId: z.uuid() });
type EnvironmentParams = z.output<typeof environmentParams>;

@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter)
@Controller("projects/:projectId/environments/:environmentId/people")
export class PersonExtensionsController {
  constructor(
    @Inject(PersonExtensionsService) private readonly extensions: PersonExtensionsService,
  ) {}

  /** Revision 31: what the extensions of every API of the environment know of a person. */
  @Route.get("extensions", { returns: { relayed: personExtensionsSchema, id: "PersonExtensions" } })
  @OnAnEnvironment()
  readPersonExtensions(
    @Param({ schema: environmentParams }) params: EnvironmentParams,
    @Query({ schema: personExtensionsQuerySchema })
    { id }: z.output<typeof personExtensionsQuerySchema>,
    @Owner() account: Account,
  ) {
    return this.extensions.read(params, id, account);
  }

  /**
   * Revision 31: runs an action of an extension on a person, once. A 409 is the refusal of the
   * extension, in the words of its author.
   */
  @Route.post("actions", {
    returns: { relayed: personActionDoneSchema, id: "PersonActionDone", status: 200 },
    errors: { 403: "Only an admin, signed in without an API key, in a protected environment" },
  })
  @OnAnEnvironment()
  actOnPerson(
    @Param({ schema: environmentParams }) params: EnvironmentParams,
    @Body({ schema: actOnPersonSchema }) body: ActOnPerson,
    @Req() request: SignedInRequest,
  ) {
    return this.extensions.act(params, body, {
      by: signedInAccount(request),
      viaKey: request.viaKey === true,
      userAgent: request.headers["user-agent"],
    });
  }
}
