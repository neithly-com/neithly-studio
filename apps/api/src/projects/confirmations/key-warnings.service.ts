import { Inject, Injectable } from "@nestjs/common";
import { type Db, draftsTable } from "@repo/db";
import type { HeldWarning, Job } from "@repo/schemas";
import { and, eq } from "drizzle-orm";

import { DB } from "#src/database";
import { ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";

/** One warning in a sentence, for the script or the assistant that is refused. */
function sayWarning(warning: HeldWarning) {
  switch (warning.kind) {
    case "migrations": {
      const each = warning.warnings.map(
        ({ kind, path, table, column }) =>
          `${kind} on ${column === undefined ? table : `${table}.${column}`} (${path})`,
      );
      return `its migrations may fail on the rows already there, or lose data: ${each.join(", ")}`;
    }
    case "checks_failed":
      return `the checks of the code did not pass${warning.step === undefined ? "" : ` (step ${warning.step})`}: job ${warning.jobId}`;
    case "secrets": {
      const each = warning.findings.map(({ path, line, kind }) => `${path} line ${line} (${kind})`);
      return `it may hold a secret, which a commit keeps in the history for good: ${each.join(", ")}`;
    }
    case "migration_unwritten":
      return "the migration of its branch could not be written, and its code reads what the database does not have";
  }
}

/**
 * The warnings an API key meets (ADR 0111). A key stands for a script or an assistant (ADR 0050):
 * where the console shows a warning to a person, who may go past it, a key is refused. The API
 * reads each warning itself, on the code the action is about, and never takes the word of the
 * caller for it.
 */
@Injectable()
export class KeyWarnings {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
  ) {}

  /** Refuses an action its warnings hold; `what` was not done, in a word or two. */
  refuse(what: string, warnings: HeldWarning[]) {
    if (warnings.length === 0) return;
    throw new ExecutorError(
      409,
      "confirmation_required",
      `${what}: ${warnings.map(sayWarning).join("; ")}. Settle it, or let a person do it from the console: an API key does not go past a warning`,
      undefined,
      undefined,
      undefined,
      { warnings },
    );
  }

  /** The checks of the commit a merge takes: none when they passed. */
  async ofCommit(projectId: string, branch: string, commit: string) {
    return this.ofChecks(
      projectId,
      branch,
      (job) => job.drafts === undefined && (job.commit === commit || waits(job)),
    );
  }

  /**
   * The checks of the drafts of a branch over its head, all of them, as they are saved now. The
   * rows about to be committed must be those the checks read: one saved again since is not.
   */
  async ofDrafts(
    projectId: string,
    branch: string,
    { commit, rows }: { commit: string; rows: readonly { path: string; updatedAt: Date }[] },
  ) {
    const saved = await this.db
      .select({ path: draftsTable.path, updatedAt: draftsTable.updatedAt })
      .from(draftsTable)
      .where(and(eq(draftsTable.projectId, projectId), eq(draftsTable.branch, branch)));
    const times = new Map(saved.map((draft) => [draft.path, draft.updatedAt.getTime()]));
    if (rows.some((row) => times.get(row.path) !== row.updatedAt.getTime())) {
      throw new ExecutorError(409, "draft_changed", "A draft was saved again: read it first");
    }
    const savedAt = Math.max(...times.values());
    return this.ofChecks(
      projectId,
      branch,
      (job) =>
        job.drafts?.count === saved.length &&
        Date.parse(job.drafts.savedAt) === savedAt &&
        (job.commit === commit || waits(job)),
    );
  }

  /** What the latest checks of this very code say; refused while they have not ended. */
  private async ofChecks(
    projectId: string,
    branch: string,
    ofThisCode: (job: Job) => boolean,
  ): Promise<HeldWarning[]> {
    const { jobs } = await this.executor.jobs(projectId, branch, "checks");
    const job = jobs.find(ofThisCode);
    if (job?.status === "passed") return [];
    if (job?.status === "failed") {
      const step = job.steps.find((one) => one.status === "failed")?.name;
      return [{ kind: "checks_failed", jobId: job.id, ...(step !== undefined && { step }) }];
    }
    throw new ExecutorError(
      409,
      "checks_needed",
      job === undefined
        ? `The checks of ${branch} did not run on this code: run them, then ask again`
        : `The checks of ${branch} have not ended (job ${job.id}): wait for them, then ask again`,
      undefined,
      undefined,
      undefined,
      job && { jobId: job.id },
    );
  }
}

/**
 * A job not started yet will read the head of its branch: its commit is not known. One that failed
 * before it read a commit says nothing of any code.
 */
const waits = (job: Job) =>
  job.commit === null && (job.status === "queued" || job.status === "running");
