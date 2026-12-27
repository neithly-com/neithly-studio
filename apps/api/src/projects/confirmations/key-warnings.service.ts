import { Inject, Injectable } from "@nestjs/common";
import type { HeldWarning, Job } from "@repo/schemas";

import { ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";

/** A draft as it was saved: saved again, it is another. */
interface SavedDraft {
  path: string;
  updatedAt: Date;
}

/** The executor keeps 20 jobs a project: enough for those of many projects at work. */
const MOST_JOBS = 5000;

/** What tells a set of drafts from any other, whatever their order. */
const setOf = (rows: readonly SavedDraft[]) =>
  JSON.stringify(rows.map((row) => `${row.updatedAt.getTime()} ${row.path}`).toSorted());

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
  constructor(@Inject(ExecutorClient) private readonly executor: ExecutorClient) {}

  /**
   * The drafts each job of checks read, in memory as the jobs of the executor are: a restart runs the
   * checks again. The job itself only counts them, which two sets of drafts may share.
   */
  private readonly read = new Map<string, string>();

  /** Keeps which drafts a job of checks reads, so that a commit of the same ones is known. */
  remember(jobId: string, rows: readonly SavedDraft[]) {
    this.read.set(jobId, setOf(rows));
    for (const oldest of this.read.keys()) {
      if (this.read.size <= MOST_JOBS) break;
      this.read.delete(oldest);
    }
  }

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
   * The checks of the very drafts a commit takes, over the head of their branch: not of others that
   * the branch holds, which could make up for what these break.
   */
  async ofDrafts(
    projectId: string,
    branch: string,
    { commit, rows }: { commit: string; rows: readonly SavedDraft[] },
  ) {
    const taken = setOf(rows);
    return this.ofChecks(
      projectId,
      branch,
      (job) => this.read.get(job.id) === taken && (job.commit === commit || waits(job)),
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
