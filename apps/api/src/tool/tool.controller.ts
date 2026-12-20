import { Controller, Get, HttpCode, Inject, Post, SerializeOptions } from "@nestjs/common";
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import { toolUpdateSchema, toolVersionSchema } from "@repo/schemas";

import { AdminOnly } from "#src/accounts/signed-in.guard";
import { ToolUpdateService } from "#src/tool/tool-update.service";
import { ToolVersionService } from "#src/tool/tool-version.service";

@ApiTags("tool")
@Controller("tool")
export class ToolController {
  constructor(
    @Inject(ToolVersionService) private readonly versions: ToolVersionService,
    @Inject(ToolUpdateService) private readonly updates: ToolUpdateService,
  ) {}

  /**
   * The version the instance runs, and whether a newer one is out on the branch it follows
   * (ADR 0040). Never an error: GitHub out of reach is `unreachable`.
   */
  @Get("version")
  @SerializeOptions({ schema: toolVersionSchema })
  @ApiOkResponse({ standardSchema: toolVersionSchema.meta({ id: "ToolVersion" }) })
  readToolVersion() {
    return this.versions.read();
  }

  /** Where the update is, or that there is no updater (ADR 0046). Never an error. */
  @Get("update")
  @SerializeOptions({ schema: toolUpdateSchema })
  @ApiOkResponse({ standardSchema: toolUpdateSchema.meta({ id: "ToolUpdate" }) })
  readToolUpdate() {
    return this.updates.read();
  }

  /** Starts the update, for an admin: the updater backs up, replaces and checks the tool. */
  @Post("update")
  @AdminOnly()
  @HttpCode(202)
  @SerializeOptions({ schema: toolUpdateSchema })
  @ApiResponse({ status: 202, standardSchema: toolUpdateSchema.meta({ id: "ToolUpdate" }) })
  @ApiForbiddenResponse({ description: "Only an admin may update the tool" })
  @ApiConflictResponse({ description: "An update is already running" })
  @ApiServiceUnavailableResponse({ description: "No updater, or it does not answer" })
  startToolUpdate() {
    return this.updates.start();
  }
}
