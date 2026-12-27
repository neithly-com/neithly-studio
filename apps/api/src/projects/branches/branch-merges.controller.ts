import {
  applyDecorators,
  Body,
  Controller,
  Inject,
  Param,
  Query,
  Req,
  UseFilters,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiFailedDependencyResponse,
  ApiNotFoundResponse,
  ApiParam,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  type AskedMerge,
  askedMergeSchema,
  type BranchPair,
  branchComparisonSchema,
  branchMergeSchema,
  branchPairSchema,
  extensionCheckSchema,
  mergeConflictSchema,
  mergeConflictsSchema,
  migrationCheckSchema,
  type ProjectParams,
  projectParamsSchema,
  repositoryErrorSchema,
  repositoryPathSchema,
  type ResolveConflicts,
  resolveConflictsSchema,
  resolvedConflictsSchema,
} from "@repo/schemas";
import { z } from "zod";

import type { SignedInRequest } from "#src/accounts/signed-in.guard";
import { BranchMergesService } from "#src/projects/branches/branch-merges.service";
import { Confirmations } from "#src/projects/confirmations/confirmations.service";
import { commitAuthorOf } from "#src/projects/repository/commit-author";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { Route } from "#src/routes/route";

const pathQuery = branchPairSchema.extend({ path: repositoryPathSchema });
const error = repositoryErrorSchema.meta({ id: "RepositoryError" });

/** A route on the merges of a project: what the executor or the remote may answer. */
const OnTheMerges = () =>
  applyDecorators(
    ApiParam({ name: "projectId", required: true, schema: { type: "string", format: "uuid" } }),
    ApiQuery({ name: "source", required: true, schema: { type: "string" } }),
    ApiQuery({ name: "target", required: true, schema: { type: "string" } }),
    ApiBadRequestResponse({
      description: "A body or a branch that is invalid",
      standardSchema: error,
    }),
    ApiNotFoundResponse({
      description: "No such project, or it has no repository yet, or no such branch",
      standardSchema: error,
    }),
    ApiServiceUnavailableResponse({
      description: "The executor does not answer, or refuses the platform",
      standardSchema: error,
    }),
    ApiConflictResponse({
      description: "A branch moved, the branches conflict or have nothing to merge",
      standardSchema: error,
    }),
    ApiFailedDependencyResponse({
      description: "The remote refused the push or the token, or could not be reached",
      standardSchema: error,
    }),
  );

/**
 * Merging a branch into another (ADR 0048): compared, its conflicts settled and merged by git,
 * with or without a remote, the two branches given by the query.
 */
@ApiTags("projects")
@UseFilters(ExecutorErrorFilter)
@Controller("projects/:projectId/branch-merges")
export class BranchMergesController {
  constructor(
    @Inject(BranchMergesService) private readonly merges: BranchMergesService,
    @Inject(Confirmations) private readonly confirmations: Confirmations,
  ) {}

  /** What merging `source` into `target` would do and bring now: commits, files and migrations. */
  @Route.get("comparison", {
    returns: { schema: branchComparisonSchema, id: "BranchComparison" },
  })
  @OnTheMerges()
  compareBranches(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: branchPairSchema }) { source, target }: BranchPair,
  ) {
    return this.merges.compare(projectId, source, target);
  }

  /** Whether the migrations apply once merged: a warning, which refuses no merge. */
  @Route.get("migration-check", {
    returns: { schema: migrationCheckSchema, id: "MigrationCheck" },
  })
  @OnTheMerges()
  checkBranchMigrations(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: branchPairSchema }) { source, target }: BranchPair,
  ) {
    return this.merges.checkMigrations(projectId, source, target);
  }

  /** Whether the extensions of both branches agree once merged: a warning, which refuses no merge. */
  @Route.get("extension-check", {
    returns: { schema: extensionCheckSchema, id: "ExtensionCheck" },
  })
  @OnTheMerges()
  checkBranchExtensions(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: branchPairSchema }) { source, target }: BranchPair,
  ) {
    return this.merges.checkExtensions(projectId, source, target);
  }

  /** The files both branches changed, which git does not merge: none when they merge. */
  @Route.get("conflicts", { returns: { schema: mergeConflictsSchema, id: "MergeConflicts" } })
  @OnTheMerges()
  listBranchConflicts(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: branchPairSchema }) { source, target }: BranchPair,
  ) {
    return this.merges.conflicts(projectId, source, target);
  }

  /** One of them: its text in both branches, and the two put together with git's marks. */
  @Route.get("conflicts/file", { returns: { schema: mergeConflictSchema, id: "MergeConflict" } })
  @OnTheMerges()
  @ApiQuery({ name: "path", required: true, schema: { type: "string" } })
  getBranchConflict(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: pathQuery }) { source, target, path }: z.output<typeof pathQuery>,
  ) {
    return this.merges.conflict(projectId, source, target, path);
  }

  /**
   * Settles them all by a merge commit of `target` on `source`: the merge is then a fast-forward.
   * Not for an API key (ADR 0111): the commit holds texts typed here, that no check has read.
   */
  @Route.post("conflicts", {
    noKeys: true,
    returns: { schema: resolvedConflictsSchema, id: "ResolvedConflicts" },
  })
  @OnTheMerges()
  resolveBranchConflicts(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: branchPairSchema }) { source, target }: BranchPair,
    @Body({ schema: resolveConflictsSchema }) body: ResolveConflicts,
    @Req() request: SignedInRequest,
  ) {
    return this.merges.resolve(projectId, source, target, body, commitAuthorOf(request));
  }

  /** A fast-forward, else a merge commit; then the target pushed when there is a remote. */
  @Route.post(undefined, {
    returns: { schema: branchMergeSchema, id: "BranchMerge", status: 200 },
  })
  @OnTheMerges()
  mergeBranches(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: branchPairSchema }) { source, target }: BranchPair,
    @Body({ schema: askedMergeSchema }) body: AskedMerge,
    @Req() request: SignedInRequest,
  ) {
    return this.confirmations.through(
      request,
      { projectId, ...body },
      {
        act: (by, key) =>
          this.merges.merge(projectId, source, target, body, commitAuthorOf(by), key),
        resultOf: ({ commit }) => ({ commit }),
      },
    );
  }
}
