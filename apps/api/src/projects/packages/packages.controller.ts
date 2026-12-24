import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  SerializeOptions,
  UseFilters,
} from "@nestjs/common";
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  changePackageSchema,
  jobSchema,
  packageDetailsQuerySchema,
  packageDetailsSchema,
  packageSearchQuerySchema,
  packageSearchSchema,
  repositoryErrorSchema,
} from "@repo/schemas";
import { z } from "zod";

import { ForReaders, type SignedInRequest } from "#src/accounts/signed-in.guard";
import { PackagesService } from "#src/projects/packages/packages.service";
import { commitAuthorOf } from "#src/projects/repository/commit-author";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";

const projectParams = z.object({ projectId: z.uuid() });
const error = repositoryErrorSchema;

/**
 * The packages of a project (ADR 0089). Reading the registry is open to a reader, like the rest of
 * the editor; changing a project is the role Developer or Admin, and allowing an install script is
 * the Admin's alone (checked in the service, since the route is the developer's).
 */
@ApiTags("projects")
@UseFilters(ExecutorErrorFilter)
@Controller("projects/:projectId/packages")
@ApiParam({ name: "projectId", required: true, schema: { type: "string", format: "uuid" } })
@ApiServiceUnavailableResponse({
  description: "The executor does not answer",
  standardSchema: error,
})
export class PackagesController {
  constructor(@Inject(PackagesService) private readonly packages: PackagesService) {}

  /** Packages of the installation's registry that match a text. */
  @Get("search")
  @ForReaders()
  @SerializeOptions({ schema: packageSearchSchema })
  @ApiOkResponse({ standardSchema: packageSearchSchema })
  @ApiBadRequestResponse({ description: "An empty or too long text", standardSchema: error })
  searchPackages(
    @Query({ schema: packageSearchQuerySchema }) query: z.output<typeof packageSearchQuerySchema>,
  ) {
    return this.packages.search(query.text);
  }

  /** The page of a package: manifest, readme, install scripts, flags. */
  @Get("details")
  @ForReaders()
  @SerializeOptions({ schema: packageDetailsSchema })
  @ApiOkResponse({ standardSchema: packageDetailsSchema })
  @ApiBadRequestResponse({
    description: "Not the name of a package of the registry",
    standardSchema: error,
  })
  @ApiNotFoundResponse({ description: "No such package or version", standardSchema: error })
  readPackage(
    @Query({ schema: packageDetailsQuerySchema }) query: z.output<typeof packageDetailsQuerySchema>,
  ) {
    return this.packages.details(query.name, query.version);
  }

  /** Adds, updates or removes a package in one commit on a branch: 202, and the job to follow. */
  @Post()
  @HttpCode(202)
  @SerializeOptions({ schema: jobSchema })
  @ApiAcceptedResponse({ standardSchema: jobSchema })
  @ApiBadRequestResponse({
    description: "A source or a version that is refused",
    standardSchema: error,
  })
  @ApiForbiddenResponse({
    description: "Only an admin allows an install script",
    standardSchema: error,
  })
  @ApiNotFoundResponse({ description: "No such project or branch", standardSchema: error })
  changePackage(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
    @Body({ schema: changePackageSchema }) body: z.output<typeof changePackageSchema>,
    @Req() request: SignedInRequest,
  ) {
    // No account (the tool before its first account, or the tests' guard) is the tool itself.
    const admin = request.account === undefined || request.account.role === "admin";
    return this.packages.change(projectId, body, commitAuthorOf(request), { admin });
  }
}
