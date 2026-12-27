import {
  applyDecorators,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  SerializeOptions,
  UseFilters,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiFailedDependencyResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  branchComparisonSchema,
  branchMergeSchema,
  branchPairSchema,
  extensionCheckSchema,
  mergeConflictSchema,
  mergeConflictsSchema,
  mergeMergeRequestSchema,
  migrationCheckSchema,
  repositoryErrorSchema,
  repositoryPathSchema,
  resolveConflictsSchema,
  resolvedConflictsSchema,
} from "@repo/schemas";
import { z } from "zod";

import type { SignedInRequest } from "#src/accounts/signed-in.guard";
import { BranchMergesService } from "#src/projects/branches/branch-merges.service";
import { commitAuthorOf } from "#src/projects/repository/commit-author";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";

const projectParams = z.object({ projectId: z.uuid() });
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
  constructor(@Inject(BranchMergesService) private readonly merges: BranchMergesService) {}

  /** What merging `source` into `target` would do and bring now: commits, files and migrations. */
  @Get("comparison")
  @OnTheMerges()
  @SerializeOptions({ schema: branchComparisonSchema })
  @ApiOkResponse({ standardSchema: branchComparisonSchema.meta({ id: "BranchComparison" }) })
  compareBranches(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
    @Query({ schema: branchPairSchema }) { source, target }: z.output<typeof branchPairSchema>,
  ) {
    return this.merges.compare(projectId, source, target);
  }

  /** Whether the migrations apply once merged: a warning, which refuses no merge. */
  @Get("migration-check")
  @OnTheMerges()
  @SerializeOptions({ schema: migrationCheckSchema })
  @ApiOkResponse({ standardSchema: migrationCheckSchema.meta({ id: "MigrationCheck" }) })
  checkBranchMigrations(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
    @Query({ schema: branchPairSchema }) { source, target }: z.output<typeof branchPairSchema>,
  ) {
    return this.merges.checkMigrations(projectId, source, target);
  }

  /** Whether the extensions of both branches agree once merged: a warning, which refuses no merge. */
  @Get("extension-check")
  @OnTheMerges()
  @SerializeOptions({ schema: extensionCheckSchema })
  @ApiOkResponse({ standardSchema: extensionCheckSchema.meta({ id: "ExtensionCheck" }) })
  checkBranchExtensions(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
    @Query({ schema: branchPairSchema }) { source, target }: z.output<typeof branchPairSchema>,
  ) {
    return this.merges.checkExtensions(projectId, source, target);
  }

  /** The files both branches changed, which git does not merge: none when they merge. */
  @Get("conflicts")
  @OnTheMerges()
  @SerializeOptions({ schema: mergeConflictsSchema })
  @ApiOkResponse({ standardSchema: mergeConflictsSchema.meta({ id: "MergeConflicts" }) })
  listBranchConflicts(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
    @Query({ schema: branchPairSchema }) { source, target }: z.output<typeof branchPairSchema>,
  ) {
    return this.merges.conflicts(projectId, source, target);
  }

  /** One of them: its text in both branches, and the two put together with git's marks. */
  @Get("conflicts/file")
  @OnTheMerges()
  @ApiQuery({ name: "path", required: true, schema: { type: "string" } })
  @SerializeOptions({ schema: mergeConflictSchema })
  @ApiOkResponse({ standardSchema: mergeConflictSchema.meta({ id: "MergeConflict" }) })
  getBranchConflict(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
    @Query({ schema: pathQuery }) { source, target, path }: z.output<typeof pathQuery>,
  ) {
    return this.merges.conflict(projectId, source, target, path);
  }

  /** Settles them all by a merge commit of `target` on `source`: the merge is then a fast-forward. */
  @Post("conflicts")
  @HttpCode(201)
  @OnTheMerges()
  @SerializeOptions({ schema: resolvedConflictsSchema })
  @ApiCreatedResponse({ standardSchema: resolvedConflictsSchema.meta({ id: "ResolvedConflicts" }) })
  resolveBranchConflicts(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
    @Query({ schema: branchPairSchema }) { source, target }: z.output<typeof branchPairSchema>,
    @Body({ schema: resolveConflictsSchema }) body: z.output<typeof resolveConflictsSchema>,
    @Req() request: SignedInRequest,
  ) {
    return this.merges.resolve(projectId, source, target, body, commitAuthorOf(request));
  }

  /** A fast-forward, else a merge commit; then the target pushed when there is a remote. */
  @Post()
  @HttpCode(200)
  @OnTheMerges()
  @SerializeOptions({ schema: branchMergeSchema })
  @ApiOkResponse({ standardSchema: branchMergeSchema.meta({ id: "BranchMerge" }) })
  mergeBranches(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
    @Query({ schema: branchPairSchema }) { source, target }: z.output<typeof branchPairSchema>,
    @Body({ schema: mergeMergeRequestSchema }) body: z.output<typeof mergeMergeRequestSchema>,
    @Req() request: SignedInRequest,
  ) {
    return this.merges.merge(
      projectId,
      source,
      target,
      body,
      commitAuthorOf(request),
      request.viaKey === true,
    );
  }
}
