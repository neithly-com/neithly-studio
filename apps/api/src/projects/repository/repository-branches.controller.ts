import { Body, Controller, Inject, Param, Query, Req, UseFilters } from "@nestjs/common";
import { ApiConflictResponse, ApiTags } from "@nestjs/swagger";
import {
  type BranchProtectionQuery,
  type BranchQuery,
  branchDeletionSchema,
  branchProtectionQuerySchema,
  branchProtectionSchema,
  createdBranchSchema,
  type DeleteBranch,
  deleteBranchSchema,
  deletedBranchSchema,
  elementIndexQuerySchema,
  type NewBranch,
  newBranchSchema,
  type ProjectParams,
  projectParamsSchema,
} from "@repo/schemas";

import type { SignedInRequest } from "#src/accounts/signed-in.guard";
import { BranchProtectionService } from "#src/projects/branches/branch-protection.service";
import { BranchesService } from "#src/projects/branches/branches.service";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { error, OnTheRepository } from "#src/projects/repository/on-the-repository";
import { Route } from "#src/routes/route";

/** The branches of the repository of a project: made, deleted, and what the host says of them. */
@ApiTags("projects")
@UseFilters(ExecutorErrorFilter)
@Controller("projects/:projectId/repository")
export class RepositoryBranchesController {
  constructor(
    @Inject(BranchesService) private readonly branches: BranchesService,
    @Inject(BranchProtectionService) private readonly protection: BranchProtectionService,
  ) {}

  @Route.post("branches", { returns: { schema: createdBranchSchema, id: "CreatedBranch" } })
  @OnTheRepository()
  @ApiConflictResponse({
    description:
      "The branch exists, or the remote has it already; or it is the one of a protected environment, and the migration of the tables of `from` is missing",
    standardSchema: error,
  })
  createRepositoryBranch(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: newBranchSchema }) body: NewBranch,
    @Req() request: SignedInRequest,
  ) {
    return this.branches.create(projectId, body, request.viaKey === true);
  }

  /** What deleting a branch would lose: its own commits, its drafts, the requests it is in. */
  @Route.get("branches/deletion", {
    returns: { schema: branchDeletionSchema, id: "BranchDeletion" },
  })
  @OnTheRepository()
  @ApiConflictResponse({
    description: "The host of the remote refuses the token its merge requests",
    standardSchema: error,
  })
  previewBranchDeletion(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: elementIndexQuerySchema }) query: BranchQuery,
  ) {
    return this.branches.deletion(projectId, query.branch);
  }

  /** Whether the host of the remote protects a branch (#570), read through its API. */
  @Route.get("branches/protection", {
    returns: { schema: branchProtectionSchema, id: "BranchProtection" },
  })
  @OnTheRepository()
  readBranchProtection(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: branchProtectionQuerySchema }) query: BranchProtectionQuery,
  ) {
    return this.protection.read(projectId, query.branch);
  }

  /** Deletes a branch, on the remote too: never an environment's, nor the default one. */
  @Route.post("branches/delete", {
    returns: { schema: deletedBranchSchema, id: "DeletedBranch", status: 200 },
  })
  @OnTheRepository()
  @ApiConflictResponse({
    description:
      "The branch is the default one, an environment's, in an open request, moved, or has commits of its own",
    standardSchema: error,
  })
  deleteRepositoryBranch(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: deleteBranchSchema }) body: DeleteBranch,
  ) {
    return this.branches.delete(projectId, body);
  }
}
