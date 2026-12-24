import { randomUUID } from "node:crypto";

import type { MigrationHint, MigrationQuestion } from "#src/migrations/migration-hints";
import type { MigrationWarning } from "#src/migrations/migration-warnings";

/**
 * What a job does, step after step. The checks: the folder of the branch, its install, its
 * checks. The tests: the same folder and install, then the tests of the project. A deploy of Dev: the same folder and install, the build, the database and Valkey of
 * the project, its migrations, then the start of its applications. The migrations: the same folder
 * and install, drizzle-kit, then a commit of what it wrote. The lockfile: the folder, the versions
 * pnpm resolves, then a commit of `pnpm-lock.yaml`. The install: the folder and its install, nothing
 * else, which the editor starts for a branch that has none, so that TypeScript can read it. The
 */
export type StepName =
  | "checkout"
  | "install"
  | "checks"
  | "tests"
  | "build"
  | "database"
  | "migrate"
  | "start"
  | "generate"
  | "lock"
  | "commit";

export type JobKind = "checks" | "tests" | "dev" | "migrations" | "lockfile" | "install";

const STEPS: Record<JobKind, StepName[]> = {
  checks: ["checkout", "install", "checks"],
  tests: ["checkout", "install", "tests"],
  dev: ["checkout", "install", "build", "database", "migrate", "start"],
  migrations: ["checkout", "install", "generate", "commit"],
  lockfile: ["checkout", "lock", "commit"],
  install: ["checkout", "install"],
};

export interface JobStep {
  name: StepName;
  status: "pending" | "running" | "passed" | "failed" | "skipped";
  startedAt: string | null;
  endedAt: string | null;
  exitCode: number | null;
  /** The end of what it wrote: enough to see why it failed. */
  output: string;
}

export interface Job {
  id: string;
  kind: JobKind;
  branch: string;
  /** The commit it checks out; null until it is read. */
  commit: string | null;
  status: "queued" | "running" | "passed" | "failed";
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  steps: JobStep[];
  /**
   * A checks job of the drafts of its branch over its commit: how many, and when the latest of them
   * was saved, as the API gave them. None: the commit alone.
   */
  drafts?: { count: number; savedAt: string };
  /**
   * A checks job: the problems the checks of the extensions of the project found (ADR 0092), each
   * with the file it speaks of; absent when they found none or the job did not run them.
   */
  problems?: { file: string; path?: string; message: string }[];
  /** A migrations job: the answers drizzle-kit was given, when it was given some. */
  hints?: MigrationHint[];
  /** A migrations job drizzle-kit stopped on a rename it could not tell: what it asked. */
  questions?: MigrationQuestion[];
  /** A migrations job that committed a migration: what its statements may do to the rows there. */
  warnings?: MigrationWarning[];
  /**
   * A deploy of Dev not made, the version before kept running: the migration of its branch could
   * not be written, and its code reads what the database does not have.
   */
  held?: "migration";
}

/** The most of a step's output a job keeps: its end, where the errors are. */
export const OUTPUT_TAIL = 64 * 1024;

/** The jobs a project keeps, the latest first. */
export const JOBS_KEPT = 20;

export function tail(text: string, size = OUTPUT_TAIL) {
  return text.length <= size ? text : `…\n${text.slice(text.length - size)}`;
}

export function newJob(branch: string, kind: JobKind = "checks"): Job {
  const step = (name: StepName): JobStep => ({
    name,
    status: "pending",
    startedAt: null,
    endedAt: null,
    exitCode: null,
    output: "",
  });
  return {
    id: randomUUID(),
    kind,
    branch,
    commit: null,
    status: "queued",
    createdAt: new Date().toISOString(),
    startedAt: null,
    endedAt: null,
    steps: STEPS[kind].map(step),
  };
}

/** Ends a deploy of Dev without making it: `commit` waits for the migration of its tables. */
export function holdDeploy(job: Job, commit: string, at = new Date().toISOString()) {
  for (const step of job.steps) step.status = "skipped";
  job.commit = commit;
  job.held = "migration";
  job.startedAt = at;
  job.endedAt = at;
  job.status = "failed";
  return job;
}

/**
 * A deploy of Dev the executor stopped in the middle, as the job it left: failed, with the reason
 * in its first step. The job itself is lost with the
 * restart, so what it had done is not known: no step is told passed.
 */
export function interruptedDeploy(id: string, branch: string, again: boolean): Job {
  const job = newJob(branch, "dev");
  const at = new Date().toISOString();
  for (const step of job.steps) step.status = "skipped";
  const [first] = job.steps;
  if (first) {
    first.status = "failed";
    first.output =
      "The execution server stopped while this deploy ran, so it did not end. " +
      (again ? "It makes the deploy again as a new job.\n" : "Deploy again to make it.\n");
  }
  return { ...job, id, status: "failed", startedAt: at, endedAt: at };
}

/**
 * The jobs of each project, in memory: a restart forgets them, and the next commit runs one, but
 * for the deploy of Dev it interrupted, made again (`DevConfig.owed`). The
 * last migration of a branch that could not be written outlives the jobs after it: Dev is held
 * while it is so (test of 2026-12-15, M4). So does the deploy it holds, until the next one: without
 * it, nothing says that Dev waits (test of 2026-12-16, N5).
 */
export class JobBoard {
  private readonly jobs = new Map<string, Job[]>();

  add(projectId: string, job: Job) {
    const list = [job, ...(this.jobs.get(projectId) ?? [])];
    const unwritten = (kept: Job, at: number) =>
      kept.kind === "migrations" &&
      kept.status === "failed" &&
      !list.slice(0, at).some((later) => later.kind === kept.kind && later.branch === kept.branch);
    // A project has one Dev, whatever branch it ran before.
    const held = (kept: Job, at: number) =>
      kept.held !== undefined && !list.slice(0, at).some((later) => later.kind === kept.kind);
    this.jobs.set(
      projectId,
      list.filter((kept, at) => at < JOBS_KEPT || unwritten(kept, at) || held(kept, at)),
    );
    return job;
  }

  list(projectId: string, branch?: string, kind?: JobKind) {
    return (this.jobs.get(projectId) ?? []).filter(
      (job) =>
        (branch === undefined || job.branch === branch) &&
        (kind === undefined || job.kind === kind),
    );
  }

  get(projectId: string, id: string) {
    return this.jobs.get(projectId)?.find((job) => job.id === id);
  }

  forget(projectId: string) {
    this.jobs.delete(projectId);
  }
}
