import {
  applyDecorators,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Put,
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
  extensionDocumentSchema,
  extensionScreensQuerySchema,
  extensionScreensSchema,
  repositoryErrorSchema,
  writtenExtensionDocumentSchema,
} from "@repo/schemas";
import { z } from "zod";

import type { SignedInRequest } from "#src/accounts/signed-in.guard";
import { ExtensionDocumentsService } from "#src/projects/branches/extension-documents.service";
import { ExtensionScreensService } from "#src/projects/branches/extension-screens.service";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";

const projectParams = z.object({ projectId: z.uuid() });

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
  ) {}

  @Get()
  @OnTheScreens()
  @SerializeOptions({ schema: extensionScreensSchema })
  @ApiOkResponse({ standardSchema: extensionScreensSchema.meta({ id: "ExtensionScreens" }) })
  readExtensionScreens(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
    @Query({ schema: extensionScreensQuerySchema })
    query: z.output<typeof extensionScreensQuerySchema>,
  ) {
    return this.screens.of(projectId, query.branch);
  }

  /** A value a screen writes into a document of its extension, kept as a draft of the branch. */
  @Put("documents")
  @OnTheScreens()
  @SerializeOptions({ schema: writtenExtensionDocumentSchema })
  @ApiOkResponse({
    standardSchema: writtenExtensionDocumentSchema.meta({ id: "WrittenExtensionDocument" }),
  })
  @ApiConflictResponse({
    description: "The branch is protected, or the document was saved since it was read",
    standardSchema: repositoryErrorSchema,
  })
  writeExtensionDocument(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
    @Body({ schema: extensionDocumentSchema }) body: z.output<typeof extensionDocumentSchema>,
    @Req() request: SignedInRequest,
  ) {
    return this.documents.write(projectId, body, request.account?.id);
  }
}
