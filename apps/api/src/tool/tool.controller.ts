import { Controller, Get, Inject, SerializeOptions } from "@nestjs/common";
import { ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { toolVersionSchema } from "@repo/schemas";

import { ToolVersionService } from "#src/tool/tool-version.service";

@ApiTags("tool")
@Controller("tool")
export class ToolController {
  constructor(@Inject(ToolVersionService) private readonly versions: ToolVersionService) {}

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
}
