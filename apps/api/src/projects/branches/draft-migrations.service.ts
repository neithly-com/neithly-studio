import { Inject, Injectable, Logger } from "@nestjs/common";
import { type Db, environmentsTable } from "@repo/db";
import {
  type BlockingMigrations,
  type MigrationTrial,
  type startLockfileSchema,
  type startMigrationsSchema,
} from "@repo/schemas";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";

import { DB } from "#src/database";
import { inBackground } from "#src/projects/background";
import { BranchCommits } from "#src/projects/branches/branch-commits.service";
import {
  fixMessage,
  migrationMessage,
  removalMessage,
} from "#src/projects/branches/draft-messages";
import { DevService } from "#src/projects/dev/dev.service";
import { ExecutorClient, ExecutorError, isMissing } from "#src/projects/repository/executor-client";
import { RepositoryService } from "#src/projects/repository/repository.service";

/**
 * The migrations and the lockfile of a branch, written again by the tool (ADR 0087): what Dev would
 * refuse, what blocks it, the jobs that commit the repair. Apart from the drafts, which hold the
 * files a person types.
 */
@Injectable()
export class DraftMigrationsService {
  private readonly logger = new Logger(DraftMigrationsService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
    @Inject(DevService) private readonly dev: DevService,
    @Inject(BranchCommits) private readonly branchCommits: BranchCommits,
  ) {}

  /**
   * Writes the migration of a branch again, with the answers to what drizzle-kit asked: whether a
   * new table or column is one gone renamed, or a new one. Committed by the tool, then the checks
   * and Dev, which the executor runs after it, as after a commit that changed the tables. Not on a
   * protected branch, which the tool commits nothing on. `repair` puts the migrations of two
   * branches in a row first (test of 2026-12-15, L1); `remove` takes out those that block Dev,
   * which no environment has applied (L6).
   */
  async migrate(projectId: string, body: z.output<typeof startMigrationsSchema>) {
    await this.repositories.existing(projectId);
    await this.branchCommits.refuseProtected(projectId, body.branch);
    if (body.remove) {
      const heldBy = await this.migrationsElsewhere(projectId, body.branch, body.remove);
      if (heldBy !== null) {
        throw new ExecutorError(
          409,
          "migrations_elsewhere",
          `${heldBy} may have applied one of these migrations`,
        );
      }
    }
    if (body.fix) {
      // Fixed only what no other environment may have applied: it would not run there again.
      const { pending } = await this.executor.tryMigrations(projectId, body.branch);
      const heldBy = await this.migrationsElsewhere(projectId, body.branch, pending);
      if (heldBy !== null) {
        throw new ExecutorError(
          409,
          "migrations_elsewhere",
          `${heldBy} may have applied one of these migrations`,
        );
      }
    }
    const job = await this.repositories.startMigrations(
      projectId,
      body.branch,
      migrationMessage(body.hints),
      {
        hints: body.hints,
        ...(body.fix
          ? {
              fix: {
                message: fixMessage(body.fix.fixes, body.fix.undoAll),
                fixes: body.fix.fixes,
                undoAll: body.fix.undoAll,
              },
            }
          : {}),
        ...(body.repair ? { repair: { message: "chore: put the migrations in a row" } } : {}),
        ...(body.remove
          ? { remove: { message: removalMessage(body.remove), migrations: body.remove } }
          : {}),
      },
    );
    this.checkAndDeploy(projectId, body.branch);
    return job;
  }

  /**
   * What Dev would refuse of the migrations of a branch it has not applied (ADR 0087), tried on its
   * rows. Nothing to try for a project with no Dev, or a branch that is not there.
   */
  async tryMigrations(projectId: string, branch: string): Promise<MigrationTrial> {
    await this.repositories.existing(projectId);
    try {
      const found = await this.executor.tryMigrations(projectId, branch);
      return {
        ...found,
        heldBy: await this.migrationsElsewhere(projectId, branch, found.pending),
      };
    } catch (error) {
      if (!isMissing(error)) throw error;
      return { pending: [], heldBy: null, trial: { state: "none" } };
    }
  }

  /**
   * The migration of a branch that does not apply in its Dev, and those to remove for the next to
   * go. None for a project with no Dev, or a branch that is not there.
   */
  async blockingMigrations(projectId: string, branch: string): Promise<BlockingMigrations> {
    await this.repositories.existing(projectId);
    try {
      const blocking = await this.executor.blockingMigrations(projectId, branch);
      return {
        ...blocking,
        heldBy: await this.migrationsElsewhere(projectId, branch, blocking.migrations),
      };
    } catch (error) {
      if (!isMissing(error)) throw error;
      return { failed: null, migrations: [], heldBy: null };
    }
  }

  /**
   * The environment that may have applied one of these migrations, if any: one the tool does not
   * deploy, whose branch has it. Dev says what it applied; Local is the machine of the person, who
   * is told.
   */
  private async migrationsElsewhere(projectId: string, branch: string, names: string[]) {
    if (names.length === 0) return null;
    const environments = await this.db
      .select({ name: environmentsTable.name, branch: environmentsTable.branch })
      .from(environmentsTable)
      .where(
        and(
          eq(environmentsTable.projectId, projectId),
          eq(environmentsTable.deployedByTool, false),
          eq(environmentsTable.readByBrowser, false),
        ),
      )
      .orderBy(environmentsTable.createdAt);
    const paths = names.map((name) => `packages/db/migrations/${name}/migration.sql`);
    for (const environment of environments) {
      if (environment.branch === null) continue;
      if (environment.branch === branch) return environment.name;
      try {
        const { files } = await this.executor.status(projectId, {
          branch: environment.branch,
          paths,
        });
        if (files.some((file) => file.sha !== null)) return environment.name;
      } catch (error) {
        // Its branch is not there yet: it runs nothing of this repository.
        if (!isMissing(error)) throw error;
      }
    }
    return null;
  }

  /**
   * Writes the lockfile of a branch again, after a registry that did not answer, then its checks and
   * Dev, as after the commit that asked for it. Not on a protected branch either.
   */
  async lock(projectId: string, { branch }: z.output<typeof startLockfileSchema>) {
    await this.repositories.existing(projectId);
    await this.branchCommits.refuseProtected(projectId, branch);
    const job = await this.repositories.startLockfile(projectId, branch, "chore: package versions");
    this.checkAndDeploy(projectId, branch);
    return job;
  }

  /** The checks of a branch and Dev, after a job that commits on it: the executor runs them next. */
  private checkAndDeploy(projectId: string, branch: string) {
    inBackground(this.logger, `Checks of ${projectId} on ${branch} not started`, () =>
      this.executor.startChecks(projectId, branch),
    );
    this.dev.inBackground(projectId, () => this.dev.redeploy(projectId, { branch }));
  }
}
