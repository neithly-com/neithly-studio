import { Module } from "@nestjs/common";

import { BranchChanges } from "#src/extensions/branch-changes";
import { ExtensionsController } from "#src/extensions/extensions.controller";
import { ExtensionsService } from "#src/extensions/extensions.service";
import { GitHub } from "#src/extensions/github";
import { MARKETPLACE_FETCH, MarketplaceService } from "#src/extensions/marketplace.service";
import { ProjectExtensionsService } from "#src/extensions/project-extensions.service";
import { TableTypesController } from "#src/extensions/table-types.controller";
import { TableTypesService } from "#src/extensions/table-types.service";
import { ProjectsModule } from "#src/projects/projects.module";

/**
 * What the console shows and does of the extensions: list, import from GitHub, remove, and add a
 * module to the applications of a project.
 */
@Module({
  imports: [ProjectsModule],
  controllers: [ExtensionsController, TableTypesController],
  providers: [
    ExtensionsService,
    ProjectExtensionsService,
    BranchChanges,
    TableTypesService,
    { provide: GitHub, useFactory: () => new GitHub() },
    MarketplaceService,
    { provide: MARKETPLACE_FETCH, useValue: (url: string, init?: RequestInit) => fetch(url, init) },
  ],
})
export class ExtensionsModule {}
