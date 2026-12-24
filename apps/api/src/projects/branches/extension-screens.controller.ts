import {
  applyDecorators,
  Controller,
  Get,
  Inject,
  Param,
  Query,
  SerializeOptions,
  UseFilters,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  extensionScreensQuerySchema,
  extensionScreensSchema,
  repositoryErrorSchema,
} from "@repo/schemas";
import { z } from "zod";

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
  constructor(@Inject(ExtensionScreensService) private readonly screens: ExtensionScreensService) {}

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
}
