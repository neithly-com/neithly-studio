import { Controller, HttpCode, Post, UseGuards } from "@nestjs/common";

import { SecretGuard } from "#src/secret";
import { WorkspacesService } from "#src/workspaces.service";

/**
 * What concerns the tools of the extensions, whichever the project: the one action the API may
 * ask beside those of a project's workspace, a fixed one that runs no command it chooses.
 */
@Controller("v1/toolchains")
@UseGuards(SecretGuard)
export class ToolchainsController {
  constructor(private readonly workspaces: WorkspacesService) {}

  /** Removes the tools no extension installed names any more. */
  @Post("prune")
  @HttpCode(200)
  prune() {
    return this.workspaces.pruneToolchains();
  }
}
