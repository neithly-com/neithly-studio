import { Controller, Get, SerializeOptions } from "@nestjs/common";
import { ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { APP_KINDS } from "@repo/app-kinds";
import { appKindsSchema } from "@repo/schemas";

import { INSTALLED_KINDS } from "#src/extensions/extensions";

@ApiTags("app-kinds")
@Controller("app-kinds")
export class ExtensionsController {
  /**
   * The kinds of application the tool knows, built in and from its extensions (ADR 0032): what
   * the console names an application by, and what « Nouvelle application » offers.
   */
  @Get()
  @SerializeOptions({ schema: appKindsSchema })
  @ApiOkResponse({ standardSchema: appKindsSchema.meta({ id: "AppKinds" }) })
  listAppKinds() {
    return {
      kinds: INSTALLED_KINDS.kinds.map((kind) => ({
        id: kind.id,
        label: kind.label,
        family: kind.family,
        language: kind.language,
        extension: !APP_KINDS.includes(kind),
        // NestJS from the base of the generator, an extension from its model.
        newApplication: kind.id === "nestjs" || INSTALLED_KINDS.models.has(kind.id),
      })),
    };
  }
}
