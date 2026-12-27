import { Body, Controller, Inject, Param, Query, Req, UseFilters } from "@nestjs/common";
import { ApiConflictResponse, ApiFailedDependencyResponse, ApiTags } from "@nestjs/swagger";
import {
  type BranchQuery,
  elementIndexQuerySchema,
  mergeConflictSchema,
  type ProjectParams,
  projectParamsSchema,
  type ToolCodeConflictQuery,
  toolCodeConflictQuerySchema,
  toolCodeSchema,
  type UpdateToolCode,
  updatedToolCodeSchema,
  updateToolCodeSchema,
} from "@repo/schemas";

import type { SignedInRequest } from "#src/accounts/signed-in.guard";
import { commitAuthorOf } from "#src/projects/repository/commit-author";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { error, OnTheRepository } from "#src/projects/repository/on-the-repository";
import { ToolCodeService } from "#src/projects/repository/tool-code.service";
import { Route } from "#src/routes/route";

/** The code the tool wrote in a project, against what it writes today (ADR 0030). */
@ApiTags("projects")
@UseFilters(ExecutorErrorFilter)
@Controller("projects/:projectId/repository")
export class ToolCodeController {
  constructor(@Inject(ToolCodeService) private readonly toolCode: ToolCodeService) {}

  /**
   * The code the tool wrote on a branch, against what it writes today (ADR 0030): what an update
   * would change, and the files both changed. Nothing is changed.
   */
  @Route.get("tool-code", { returns: { schema: toolCodeSchema, id: "ToolCode" } })
  @OnTheRepository()
  readToolCode(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: elementIndexQuerySchema }) query: BranchQuery,
  ) {
    return this.toolCode.read(projectId, query.branch);
  }

  /** One of the files both changed: `source` is the project's, `target` the tool's. */
  @Route.get("tool-code/conflict", {
    returns: { schema: mergeConflictSchema, id: "MergeConflict" },
  })
  @OnTheRepository()
  readToolCodeConflict(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: toolCodeConflictQuerySchema }) query: ToolCodeConflictQuery,
  ) {
    return this.toolCode.conflict(projectId, query);
  }

  /**
   * Makes a branch that has the code of the tool up to date, every conflict settled, and opens its
   * merge request: `request` null and a `refusal` when the host of the remote does not open it.
   */
  @Route.post("tool-code", { returns: { schema: updatedToolCodeSchema, id: "UpdatedToolCode" } })
  @OnTheRepository()
  @ApiConflictResponse({
    description:
      "The branch moved, a file is left in conflict (`paths`), or there is nothing to update",
    standardSchema: error,
  })
  @ApiFailedDependencyResponse({
    description: "The remote refused the push or the token, or could not be reached",
    standardSchema: error,
  })
  updateToolCode(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: updateToolCodeSchema }) body: UpdateToolCode,
    @Req() request: SignedInRequest,
  ) {
    return this.toolCode.update(projectId, body, commitAuthorOf(request));
  }
}
