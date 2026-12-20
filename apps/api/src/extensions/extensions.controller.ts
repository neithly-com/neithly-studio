import {
  type ArgumentsHost,
  Body,
  Catch,
  Controller,
  Delete,
  type ExceptionFilter,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  SerializeOptions,
  UseFilters,
} from "@nestjs/common";
import {
  ApiConflictResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from "@nestjs/swagger";
import { APP_KINDS } from "@repo/app-kinds";
import { ExtensionStore } from "@repo/app-kinds/store";
import {
  appKindsSchema,
  extensionItemSchema,
  extensionSourceQuerySchema,
  extensionSourcesSchema,
  extensionsSchema,
  installExtensionSchema,
} from "@repo/schemas";
import { z } from "zod";

import { ExtensionsService } from "#src/extensions/extensions.service";
import { GitHubError } from "#src/extensions/github";

const STATUS: Record<GitHubError["problem"], number> = {
  repository_not_found: 404,
  ref_not_found: 404,
  github_unavailable: 502,
  too_large: 413,
};

/** What GitHub could not give is the API's answer: a status, its problem, its message. */
@Catch(GitHubError)
class GitHubErrorFilter implements ExceptionFilter {
  catch(error: GitHubError, host: ArgumentsHost) {
    const response = host
      .switchToHttp()
      .getResponse<{ err?: unknown; status(code: number): { json(body: unknown): void } }>();
    response.err = error;
    const statusCode = STATUS[error.problem];
    response
      .status(statusCode)
      .json({ statusCode, problem: error.problem, message: error.message });
  }
}

const extensionParams = z.object({ extensionId: z.string().min(1).max(40) });

@ApiTags("extensions")
@UseFilters(GitHubErrorFilter)
@Controller()
export class ExtensionsController {
  constructor(
    @Inject(ExtensionStore) private readonly store: ExtensionStore,
    @Inject(ExtensionsService) private readonly extensions: ExtensionsService,
  ) {}

  /**
   * The kinds of application the tool knows, built in and from its extensions (ADR 0032): what
   * the console names an application by, and what « Nouvelle application » offers.
   */
  @Get("app-kinds")
  @SerializeOptions({ schema: appKindsSchema })
  @ApiOkResponse({ standardSchema: appKindsSchema.meta({ id: "AppKinds" }) })
  listAppKinds() {
    const { kinds, extensions } = this.store.read();
    return {
      kinds: kinds.map((kind) => ({
        id: kind.id,
        label: kind.label,
        family: kind.family,
        language: kind.language,
        extension: !APP_KINDS.includes(kind),
        // NestJS from the base of the generator, an extension from its model.
        newApplication:
          kind.id === "nestjs" ||
          extensions.some((each) => each.kind.id === kind.id && each.model !== undefined),
      })),
    };
  }

  /** The extensions of the instance, each with the applications of the projects it serves. */
  @Get("extensions")
  @SerializeOptions({ schema: extensionsSchema })
  @ApiOkResponse({ standardSchema: extensionsSchema.meta({ id: "Extensions" }) })
  listExtensions() {
    return this.extensions.list();
  }

  /** What a public GitHub repository offers at a tag or a branch, before it is imported. */
  @Get("extensions/sources")
  @SerializeOptions({ schema: extensionSourcesSchema })
  @ApiOkResponse({ standardSchema: extensionSourcesSchema.meta({ id: "ExtensionSources" }) })
  @ApiNotFoundResponse({ description: "No such public repository, or no such tag or branch" })
  readExtensionSources(
    @Query({ schema: extensionSourceQuerySchema })
    query: z.output<typeof extensionSourceQuerySchema>,
  ) {
    return this.extensions.sources(query.repository, query.ref);
  }

  /** Imports an extension, or updates the one installed from the same repository. */
  @Post("extensions")
  @SerializeOptions({ schema: extensionItemSchema })
  @ApiOkResponse({ standardSchema: extensionItemSchema.meta({ id: "ExtensionItem" }) })
  @ApiConflictResponse({
    description: "Invalid, a kind of the tool's own, or an id installed from another repository",
  })
  @HttpCode(200)
  installExtension(
    @Body({ schema: installExtensionSchema }) body: z.output<typeof installExtensionSchema>,
  ) {
    return this.extensions.install(body);
  }

  @Delete("extensions/:extensionId")
  @HttpCode(204)
  @ApiNoContentResponse({ description: "Removed: no project can use its kind any more" })
  @ApiConflictResponse({ description: "Shipped with the tool, or an application is of its kind" })
  async removeExtension(
    @Param({ schema: extensionParams }) { extensionId }: z.output<typeof extensionParams>,
  ) {
    await this.extensions.remove(extensionId);
  }
}
