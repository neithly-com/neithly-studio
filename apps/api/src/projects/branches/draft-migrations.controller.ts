import { Body, Controller, Inject, Param, Query, UseFilters } from "@nestjs/common";
import { ApiConflictResponse, ApiTags } from "@nestjs/swagger";
import {
  blockingMigrationsSchema,
  type BranchQuery,
  elementIndexQuerySchema,
  jobSchema,
  migrationTrialSchema,
  type ProjectParams,
  projectParamsSchema,
  type StartLockfile,
  startLockfileSchema,
  type StartMigrations,
  startMigrationsSchema,
} from "@repo/schemas";

import { DraftMigrationsService } from "#src/projects/branches/draft-migrations.service";
import { error, OnTheDrafts } from "#src/projects/branches/on-the-drafts";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { Route } from "#src/routes/route";

/** The migrations and the lockfile of a branch, written again when the tool could not. */
@ApiTags("projects")
@UseFilters(ExecutorErrorFilter)
@Controller("projects/:projectId/repository")
export class DraftMigrationsController {
  constructor(
    @Inject(DraftMigrationsService) private readonly migrations: DraftMigrationsService,
  ) {}

  /**
   * Writes the migration of a branch again, with the answers to what drizzle-kit asked of the one
   * before (rename or new): 202, and the job to follow. The checks and Dev follow it, as after a
   * commit that changed the tables.
   */
  @Route.post("migrations", { returns: { schema: jobSchema, status: 202 } })
  @OnTheDrafts()
  @ApiConflictResponse({
    description:
      "The branch is protected; the history cannot be read (migrations_unreadable), or the migrations to remove, or the columns to fix, are not those that block Dev (migrations_changed), or a fix cannot be made as asked (fix_refused), or another environment may have applied one (migrations_elsewhere): nothing is committed",
    standardSchema: error,
  })
  startMigrations(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: startMigrationsSchema }) body: StartMigrations,
  ) {
    return this.migrations.migrate(projectId, body);
  }

  /**
   * The migration that does not apply in Dev, as its last deploy of the branch said, and those to
   * remove for the next ones to go: asked with `remove`, none else.
   */
  @Route.get("migrations/blocking", {
    returns: { schema: blockingMigrationsSchema, id: "BlockingMigrations" },
  })
  @OnTheDrafts()
  readBlockingMigrations(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: elementIndexQuerySchema }) query: BranchQuery,
  ) {
    return this.migrations.blockingMigrations(projectId, query.branch);
  }

  /**
   * What Dev would refuse of the migrations of a branch that it has not applied (ADR 0087): each
   * column, with the rows it refuses, found by trying them on its data and undoing it all. Asked
   * with `fix` of the migrations.
   */
  @Route.get("migrations/trial", {
    returns: { schema: migrationTrialSchema, id: "MigrationTrial" },
  })
  @OnTheDrafts()
  tryMigrations(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Query({ schema: elementIndexQuerySchema }) query: BranchQuery,
  ) {
    return this.migrations.tryMigrations(projectId, query.branch);
  }

  /**
   * Writes `pnpm-lock.yaml` of a branch again, which the tool does after a commit that changes a
   * manifest, when that failed: 202, and the job to follow. The checks and Dev follow it.
   */
  @Route.post("lockfile", { returns: { schema: jobSchema, status: 202 } })
  @OnTheDrafts()
  @ApiConflictResponse({ description: "The branch is protected", standardSchema: error })
  startLockfile(
    @Param({ schema: projectParamsSchema }) { projectId }: ProjectParams,
    @Body({ schema: startLockfileSchema }) body: StartLockfile,
  ) {
    return this.migrations.lock(projectId, body);
  }
}
