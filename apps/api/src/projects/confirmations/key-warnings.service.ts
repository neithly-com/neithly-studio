import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import { Inject, Injectable } from "@nestjs/common";
import type { HeldAction, HeldWarning, Job } from "@repo/schemas";

import { ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";

/** A draft as it was saved: saved again, or its text changed, it is another. */
interface SavedDraft {
  path: string;
  content: string | null;
  updatedAt: Date;
}

/** The executor keeps 20 jobs a project: enough for those of many projects at work. */
const MOST_JOBS = 5000;

/** What tells a set of drafts from any other, whatever their order. */
function setOf(rows: readonly SavedDraft[]) {
  const each = rows.map(({ path, content, updatedAt }) =>
    JSON.stringify([path, updatedAt.getTime(), content]),
  );
  return createHash("sha256").update(each.toSorted().join("\n")).digest("hex");
}

/** What a request made with an API key holds: the action, and all a person must know of it. */
export interface Held {
  action: HeldAction;
  warnings: HeldWarning[];
  /** The drafts of a commit, as they are saved: the action names them, and says nothing of them. */
  drafts?: string;
}

/** What an API key may do of an action its warnings hold: nothing, unless a person authorised it. */
export interface KeyUse {
  /** What the assistant says it found wrong itself. */
  reported?: readonly string[] | undefined;
  /** What a person read and authorised, in the console. */
  authorised?: Held;
}

/** Refused for its warnings: `asked` is what a person may be asked to authorise. */
export class HeldError extends ExecutorError {
  constructor(
    readonly asked: Held,
    confirmationId?: string,
  ) {
    const next =
      confirmationId === undefined
        ? "Settle it, or ask the person of the key with askConfirmation: an API key does not go past a warning"
        : `The person of the key is asked in the console: read the answer of confirmation ${confirmationId}`;
    super(
      409,
      "confirmation_required",
      `${NOT_DONE[asked.action.kind]}: ${asked.warnings.map(sayWarning).join("; ")}. ${next}`,
      undefined,
      undefined,
      undefined,
      { warnings: asked.warnings, ...(confirmationId !== undefined && { confirmationId }) },
    );
  }
}

const NOT_DONE = { merge: "Not merged", commit: "Not committed", deploy: "Not deployed" };

/** The same action on the same code, whatever its warnings. */
const sameCode = (a: Held, b: Held) =>
  isDeepStrictEqual([a.action, a.drafts], [b.action, b.drafts]);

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
    case "reported":
      return `the assistant that asks reports: ${warning.problems.join(", ")}`;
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

  /**
   * Refuses an action its warnings hold. One a person authorised goes on, as long as it is still the
   * one they read: the same code, and no warning they did not see.
   */
  hold(held: Held, { authorised, reported = [] }: KeyUse) {
    if (authorised === undefined) {
      const warnings = [
        ...held.warnings,
        ...(reported.length > 0 ? [{ kind: "reported" as const, problems: [...reported] }] : []),
      ];
      if (warnings.length > 0) throw new HeldError({ ...held, warnings });
      return;
    }
    const seen = (warning: HeldWarning) =>
      authorised.warnings.some((one) => isDeepStrictEqual(one, warning));
    if (!sameCode(held, authorised) || !held.warnings.every(seen)) {
      throw new ExecutorError(
        409,
        "confirmation_stale",
        "What was authorised changed since: nothing is done, ask again",
      );
    }
  }

  /** What a commit takes: the drafts, as they are saved. */
  draftsOf(rows: readonly SavedDraft[]) {
    return setOf(rows);
  }

  /** The checks of the commit a merge takes: none when they passed. */
  async ofCommit(projectId: string, branch: string, commit: string, key: KeyUse) {
    if (knownToFail(key)) return [];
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
    key: KeyUse,
  ) {
    if (knownToFail(key)) return [];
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

/**
 * A person authorised it though the checks failed: they are not asked again, since `hold` makes sure
 * the code is the same, and the executor may have forgotten the job.
 */
const knownToFail = ({ authorised }: KeyUse) =>
  authorised?.warnings.some((warning) => warning.kind === "checks_failed") === true;
