import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  hasConflictMarks,
  type mergeMergeRequestSchema,
  type resolveConflictsSchema,
} from "@repo/schemas";
import type { z } from "zod";

import { bestEffort, inBackground } from "#src/projects/background";
import { BranchCommits } from "#src/projects/branches/branch-commits.service";
import { DevService } from "#src/projects/dev/dev.service";
import type { CommitAuthor } from "#src/projects/repository/commit-author";
import { ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";
import { RepositoryService } from "#src/projects/repository/repository.service";

/** The pushes the server turned down or the branch it moved on: the tool takes its branches. */
const REMOTE_REFUSALS = new Set(["remote_moved", "remote_refused", "remote_workflows"]);

/**
 * Merging one branch into another from the editor (ADR 0048), through git, with or without a
 * remote: the target is pushed when there is one. No request is kept: a pull request is the host's
 * business. The same comparison, conflicts and merge as ADR 0029 made for a request, asked by the
 * two branches.
 */
@Injectable()
export class BranchMergesService {
  private readonly logger = new Logger(BranchMergesService.name);

  constructor(
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
    @Inject(BranchCommits) private readonly branchCommits: BranchCommits,
    @Inject(DevService) private readonly dev: DevService,
  ) {}

  /** The branches as the remote has them now, when there is one: a project without it is local. */
  private async fresh(projectId: string) {
    await this.repositories.existing(projectId);
    try {
      await this.repositories.fetch(projectId);
    } catch (error) {
      if (!(error instanceof ExecutorError && error.problem === "no_remote")) {
        throw error;
      }
    }
  }

  /** What merging `source` into `target` would do and bring: commits, files, migrations. */
  async compare(projectId: string, source: string, target: string) {
    await this.fresh(projectId);
    return this.executor.compare(projectId, source, target);
  }

  /** Whether the migrations apply once merged: a warning, which refuses nothing. */
  async checkMigrations(projectId: string, source: string, target: string) {
    await this.fresh(projectId);
    return this.executor.checkMigrations(projectId, source, target);
  }

  async conflicts(projectId: string, source: string, target: string) {
    await this.fresh(projectId);
    return this.executor.conflicts(projectId, source, target);
  }

  async conflict(projectId: string, source: string, target: string, path: string) {
    await this.repositories.existing(projectId);
    return this.executor.conflict(projectId, source, target, path);
  }

  /**
   * Settles the conflicts by a merge commit of the target on the source, on the heads the page
   * showed: the merge is then a fast-forward. Not on the branch of a protected environment, which
   * takes its changes by a merge alone, nor with a text git's marks are left in.
   */
  async resolve(
    projectId: string,
    source: string,
    target: string,
    body: z.output<typeof resolveConflictsSchema>,
    author: CommitAuthor,
  ) {
    await this.repositories.existing(projectId);
    await this.branchCommits.refuseProtected(projectId, source);
    const marked = body.files.filter(
      (file) => "content" in file && hasConflictMarks(file.content, source, target),
    );
    if (marked.length > 0) {
      throw new ExecutorError(
        409,
        "merge_conflict",
        "Conflict marks are left",
        marked.map((file) => file.path),
      );
    }
    let resolved;
    try {
      resolved = await this.repositories.resolveConflicts(projectId, {
        source,
        target,
        expected: body.expected,
        message: `Merge branch '${target}' into ${source}\n`,
        author,
        files: body.files,
      });
    } catch (error) {
      await this.refetchAfter(projectId, error);
      throw error;
    }
    await this.branchCommits.follow(projectId, {
      branch: source,
      commit: resolved.commit,
      paths: body.files.map((file) => file.path),
    });
    return { branch: resolved.branch, commit: resolved.commit };
  }

  /**
   * Merges `source` into `target` on the heads the page showed: a fast-forward, else a merge commit
   * by the person who merges, then the target pushed when there is a remote. The target is then
   * checked, and deployed again when Dev runs it, as after a commit. Refused for tables whose
   * migration is missing.
   */
  async merge(
    projectId: string,
    source: string,
    target: string,
    body: z.output<typeof mergeMergeRequestSchema>,
    author: CommitAuthor,
  ) {
    await this.repositories.existing(projectId);
    const unwritten = await this.branchCommits.refuseUnwritten(
      projectId,
      await this.executor.compare(projectId, source, target),
    );
    let merged;
    try {
      merged = await this.repositories.mergeBranches(projectId, {
        source,
        target,
        expected: body.expected,
        // As git names a merge: conventions of commit titles leave such a title alone.
        message: `Merge branch '${source}' into ${target}\n`,
        author,
      });
    } catch (error) {
      await this.refetchAfter(projectId, error);
      throw error;
    }
    if (unwritten) {
      await this.branchCommits.writeMigration(projectId, { branch: target, commit: merged.commit });
    }
    inBackground(this.logger, `Checks of ${projectId} on ${target} not started`, () =>
      this.executor.startChecks(projectId, target),
    );
    this.dev.inBackground(projectId, () => this.dev.redeploy(projectId, { branch: target }));
    return { commit: merged.commit, method: merged.method };
  }

  private async refetchAfter(projectId: string, error: unknown) {
    if (error instanceof ExecutorError && REMOTE_REFUSALS.has(error.problem)) {
      await bestEffort(this.logger, `Branches of ${projectId} not fetched`, () =>
        this.repositories.fetch(projectId),
      );
    }
  }
}
