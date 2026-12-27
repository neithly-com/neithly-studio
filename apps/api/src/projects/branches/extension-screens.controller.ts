import {
  applyDecorators,
  Body,
  Controller,
  Inject,
  Param,
  Post,
  Query,
  Req,
  SerializeOptions,
  UseFilters,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  type ExtensionDocument,
  extensionDocumentSchema,
  type ExtensionScreensQuery,
  extensionScreensQuerySchema,
  extensionScreensSchema,
  type ProjectParams,
  projectParamsSchema,
  repositoryErrorSchema,
  type RestoreExtension,
  restoredExtensionSchema,
  restoreExtensionSchema,
  type SimulateExtension,
  simulatedExtensionSchema,
  simulateExtensionSchema,
  writtenExtensionDocumentSchema,
} from "@repo/schemas";

import type { SignedInRequest } from "#src/accounts/signed-in.guard";
import { ExtensionDocumentsService } from "#src/projects/branches/extension-documents.service";
import { ExtensionRestoreService } from "#src/projects/branches/extension-restore.service";
import { ExtensionScreensService } from "#src/projects/branches/extension-screens.service";
import { ExtensionSimulationService } from "#src/projects/branches/extension-simulation.service";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { Route } from "#src/routes/route";

/** What the executor may answer too, since the service reads the repository through it. */
const OnTheScreens = () =>
  applyDecorators(
    ApiParam({ name: "projectId", required: true, schema: { type: "string", format: "uuid" } }),
    ApiBadRequestResponse({
      description: "A query that is invalid",
      standardSchema: repositoryErrorSchema,
    }),
    ApiNotFoundResponse({
      description: "No such project, repository or branch",
      standardSchema: repositoryErrorSchema,
    }),
    ApiServiceUnavailableResponse({
      description: "The executor does not answer",
      standardSchema: repositoryErrorSchema,
    }),
  );

/** The screens of the extensions of a branch, with its changes over its head (ADR 0090). */
@ApiTags("projects")
@UseFilters(ExecutorErrorFilter)
@Controller("projects/:projectId/extension-screens")
export class ExtensionScreensController {
  constructor(
    @Inject(ExtensionScreensService) private readonly screens: ExtensionScreensService,
    @Inject(ExtensionDocumentsService) private readonly documents: ExtensionDocumentsService,
    @Inject(ExtensionRestoreService) private readonly restoring: ExtensionRestoreService,
    @Inject(ExtensionSimulationService) private readonly simulation: ExtensionSimulationService,
  ) {}

  @Route.get(undefined, { returns: { schema: extensionScreensSchema, id: "ExtensionScreens" } })
  @OnTheScreens()
  readExtensionScreens(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: extensionScreensQuerySchema }) query: ExtensionScreensQuery,
  ) {
    return this.screens.of(projectId, query.branch);
  }

  /** A value a screen writes into a document of its extension, kept as a draft of the branch. */
  @Route.put("documents", {
    returns: { schema: writtenExtensionDocumentSchema, id: "WrittenExtensionDocument" },
  })
  @OnTheScreens()
  @ApiConflictResponse({
    description: "The branch is protected, or the document was saved since it was read",
    standardSchema: repositoryErrorSchema,
  })
  writeExtensionDocument(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: extensionDocumentSchema }) body: ExtensionDocument,
    @Req() request: SignedInRequest,
  ) {
    return this.documents.write(projectId, body, request.account?.id);
  }

  /**
   * Puts the official files of an extension the tool hides for having been changed back into the
   * changes of the branch, never a commit.
   */
  // Not on `Route`: it answers 201 (the default of a POST) but its OpenAPI says 200, and moving it
  // would change the generated document. `Route.post` once the document may say 201.
  @Post("restore")
  @OnTheScreens()
  @SerializeOptions({ schema: restoredExtensionSchema })
  @ApiOkResponse({ standardSchema: restoredExtensionSchema.meta({ id: "RestoredExtension" }) })
  @ApiConflictResponse({
    description: "The branch is protected",
    standardSchema: repositoryErrorSchema,
  })
  restoreExtensionScreens(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: restoreExtensionSchema }) body: RestoreExtension,
    @Req() request: SignedInRequest,
  ) {
    return this.restoring.restore(projectId, body, request.account?.id);
  }

  /**
   * What a role and some profiles could do on Dev, counted by the code of the extension that runs
   * there. Reads only: the rules counted are those running on Dev, never the branch's drafts.
   */
  @Route.post("simulate", {
    returns: { schema: simulatedExtensionSchema, id: "SimulatedExtension", status: 200 },
  })
  @OnTheScreens()
  @ApiConflictResponse({
    description: "No app of Dev can simulate yet",
    standardSchema: repositoryErrorSchema,
  })
  simulateExtension(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: simulateExtensionSchema }) body: SimulateExtension,
  ) {
    return this.simulation.simulate(projectId, body);
  }
}
