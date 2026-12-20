import { Module } from "@nestjs/common";

import { ExtensionsController } from "#src/extensions/extensions.controller";

/** The extensions of the tool (ADR 0032): what they bring, read once as the API starts. */
@Module({ controllers: [ExtensionsController] })
export class ExtensionsModule {}
