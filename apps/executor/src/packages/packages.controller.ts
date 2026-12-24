import { Controller, Get, Query, UseFilters, UseGuards } from "@nestjs/common";
import { z } from "zod";

import { PackagesService } from "#src/packages/packages.service";
import { SecretGuard } from "#src/secret";
import { WorkspaceErrors } from "#src/workspaces.controller";

const searchQuery = z.object({ text: z.string().min(1).max(100) });
// Checked in the registry client, which refuses a bad name or version with a 400 before any request.
const detailsQuery = z.object({
  name: z.string().min(1).max(214),
  version: z.string().max(64).optional(),
});

/**
 * What a person reads before adding a package, whichever the project (ADR 0089): only the registry
 * of the installation is asked, and the name and version are checked before. The API checks the
 * role; nothing here changes a project.
 */
@Controller("v1/packages")
@UseGuards(SecretGuard)
@UseFilters(WorkspaceErrors)
export class PackagesController {
  constructor(private readonly packages: PackagesService) {}

  @Get("search")
  searchPackages(@Query({ schema: searchQuery }) query: z.output<typeof searchQuery>) {
    return this.packages.search(query.text);
  }

  @Get("details")
  readPackage(@Query({ schema: detailsQuery }) query: z.output<typeof detailsQuery>) {
    return this.packages.details(query.name, query.version);
  }
}
