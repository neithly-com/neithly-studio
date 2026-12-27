import { Body, Controller, Inject, Param, Query, Req, UseFilters } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  type ChangePackage,
  changePackageSchema,
  packageChangedSchema,
  type PackageAvatarQuery,
  type PackageDetailsQuery,
  type PackageDownloadsQuery,
  type PackageLogoQuery,
  type PackagePopularQuery,
  type PackageSearchQuery,
  packageDetailsQuerySchema,
  packageDownloadsQuerySchema,
  packageDownloadsSchema,
  packageDetailsSchema,
  packageAvatarQuerySchema,
  packageAvatarSchema,
  packageLogoQuerySchema,
  packageLogoSchema,
  packageSearchQuerySchema,
  packagePopularQuerySchema,
  packagePopularSchema,
  packageSearchSchema,
  type ProjectParams,
  projectParamsSchema,
  repositoryErrorSchema,
} from "@repo/schemas";

import type { SignedInRequest } from "#src/accounts/signed-in.guard";
import { PackagesService } from "#src/projects/packages/packages.service";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { Route } from "#src/routes/route";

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
  @Route.get("search", { access: "reader", returns: { schema: packageSearchSchema } })
  @ApiBadRequestResponse({ description: "An empty or too long text", standardSchema: error })
  searchPackages(@Query({ schema: packageSearchQuerySchema }) query: PackageSearchQuery) {
    return this.packages.search(query.text);
  }

  /** The popular packages of the frameworks of a project, in the order of npm's own score. */
  @Route.get("popular", { access: "reader", returns: { schema: packagePopularSchema } })
  @ApiBadRequestResponse({ description: "No framework, or one not listed", standardSchema: error })
  popularPackages(@Query({ schema: packagePopularQuerySchema }) query: PackagePopularQuery) {
    return this.packages.popular(query.frameworks);
  }

  /** The logo of a package, as a small `data:` URL or null: never an error (see the schema). */
  @Route.get("logo", { access: "reader", returns: { schema: packageLogoSchema } })
  @ApiBadRequestResponse({
    description: "Not the name of a package of the registry",
    standardSchema: error,
  })
  readPackageLogo(@Query({ schema: packageLogoQuerySchema }) query: PackageLogoQuery) {
    return this.packages.logo(query.name);
  }

  /** The picture of a collaborator, as a small `data:` URL or null: never an error (see the schema). */
  @Route.get("avatar", { access: "reader", returns: { schema: packageAvatarSchema } })
  @ApiBadRequestResponse({
    description: "Not the name of a package of the registry",
    standardSchema: error,
  })
  readPackageAvatar(@Query({ schema: packageAvatarQuerySchema }) query: PackageAvatarQuery) {
    return this.packages.avatar(query.name, query.maintainer);
  }

  /** The page of a package: manifest, readme, install scripts, flags. */
  @Route.get("details", { access: "reader", returns: { schema: packageDetailsSchema } })
  @ApiBadRequestResponse({
    description: "Not the name of a package of the registry",
    standardSchema: error,
  })
  @ApiNotFoundResponse({ description: "No such package or version", standardSchema: error })
  readPackage(@Query({ schema: packageDetailsQuerySchema }) query: PackageDetailsQuery) {
    return this.packages.details(query.name, query.version);
  }

  /** The downloads of each of the last 52 weeks, for the chart of the page of a package. */
  @Route.get("downloads", { access: "reader", returns: { schema: packageDownloadsSchema } })
  @ApiBadRequestResponse({
    description: "Not the name of a package of the registry",
    standardSchema: error,
  })
  readPackageDownloads(
    @Query({ schema: packageDownloadsQuerySchema }) query: PackageDownloadsQuery,
  ) {
    return this.packages.downloads(query.name);
  }

  /** Adds, updates or removes a package as drafts of a branch: nothing is committed. */
  @Route.post(undefined, { returns: { schema: packageChangedSchema, status: 200 } })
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
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: changePackageSchema }) body: ChangePackage,
    @Req() request: SignedInRequest,
  ) {
    // No account (the tool before its first account, or the tests' guard) is the tool itself.
    // Without an account nobody is an admin: the default refuses (the guard always sets one).
    const admin = request.account?.role === "admin";
    return this.packages.change(projectId, body, { admin });
  }
}
