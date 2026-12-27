import { Inject, Injectable, Logger } from "@nestjs/common";
import { type Db, draftsTable, environmentsTable } from "@repo/db";
import type { BranchDeletion, deleteBranchSchema, newBranchSchema } from "@repo/schemas";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";

import { DB } from "#src/database";
import { bestEffort } from "#src/projects/background";
import { BranchCommits } from "#src/projects/branches/branch-commits.service";
import { ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";
import { RepositoryService } from "#src/projects/repository/repository.service";

/** The drafts of a branch the preview of its deletion names (it counts them all). */
const DRAFTS_SHOWN = 50;

/**
 * Making a branch of a project, and deleting one (ADR 0029), once merged or given up: what it would
 * take with it, said first, then the deletion, on the remote too. Never the branch an environment
 * runs.
 */
@Injectable()
export class BranchesService {
  private readonly logger = new Logger(BranchesService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(BranchCommits) private readonly branchCommits: BranchCommits,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
  ) {}

  /**
   * Makes a branch at the head of another. The one an environment lacks, as its first promotion
   * makes it at a host, is refused what a merge into it is.
   */
  async create(projectId: string, body: z.output<typeof newBranchSchema>, viaKey = false) {
    await this.repositories.existing(projectId);
    // The first promotion makes the branch of a protected environment: not for a key (ADR 0050).
    if (viaKey) await this.branchCommits.refuseProtected(projectId, body.name);
    const [environment] = await this.db
      .select({ id: environmentsTable.id })
      .from(environmentsTable)
      .where(
        and(eq(environmentsTable.projectId, projectId), eq(environmentsTable.branch, body.name)),
      )
      .limit(1);
    if (environment && body.from !== body.name) {
      const compared = await this.executor.compare(projectId, body.from, body.name);
      await this.branchCommits.refuseUnwritten(projectId, compared);
    }
    return this.repositories.createBranch(projectId, body);
  }

  /** What deleting a branch would take with it: its own commits, and the drafts kept on it. */
  async deletion(projectId: string, branch: string): Promise<BranchDeletion> {
    await this.repositories.existing(projectId);
    const own = await this.executor.ownCommits(projectId, branch);
    const drafts = await this.db
      .select({ path: draftsTable.path })
      .from(draftsTable)
      .where(and(eq(draftsTable.projectId, projectId), eq(draftsTable.branch, branch)))
      .orderBy(draftsTable.path);
    return {
      branch: own.branch,
      head: own.head,
      commits: { total: own.total, items: own.items },
      drafts: drafts.length,
      draftPaths: drafts.slice(0, DRAFTS_SHOWN).map(({ path }) => path),
    };
  }

  /**
   * Deletes a branch at the head the page showed, on the remote first when there is one. Its drafts
   * stay, found as those of any branch that is gone (ADR 0019). A remote that moved or refuses
   * leaves it, and the tool takes the remote's branches.
   */
  async delete(projectId: string, body: z.output<typeof deleteBranchSchema>) {
    await this.repositories.existing(projectId);
    const [environment] = await this.db
      .select({ name: environmentsTable.name })
      .from(environmentsTable)
      .where(
        and(eq(environmentsTable.projectId, projectId), eq(environmentsTable.branch, body.name)),
      )
      .limit(1);
    if (environment) {
      throw new ExecutorError(
        409,
        "branch_of_environment",
        `The branch ${body.name} is the one of ${environment.name}`,
      );
    }
    try {
      return await this.repositories.deleteBranch(projectId, body);
    } catch (error) {
      if (error instanceof ExecutorError && error.problem === "remote_moved") {
        await bestEffort(this.logger, `Branches of ${projectId} not fetched`, () =>
          this.repositories.fetch(projectId),
        );
      }
      throw error;
    }
  }
}
