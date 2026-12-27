import { z } from "zod";

import { migrationWarningSchema } from "./repository";
import { secretFindingSchema } from "./secrets";

/** What failed with the repository, for the page to say it. */
export const REPOSITORY_PROBLEMS = [
  /**
   * The executor does not answer, or refuses the platform (its secret); or the API's formatter
   * does not answer.
   */
  "executor_unavailable",
  /** The remote refused the token. */
  "remote_auth",
  "remote_unreachable",
  "remote_failed",
  /** The remote moved since the last fetch. */
  "remote_moved",
  "remote_not_empty",
  "has_remote",
  "no_remote",
  "workspace_exists",
  /** The npm registry of the installation does not answer (ADR 0089). */
  "registry_unavailable",
  "branch_exists",
  /** The branch moved since the change was made. */
  "branch_moved",
  "not_found",
  "invalid",
  "too_large",
  /** The branch changed a draft's file since it started: merge it first. */
  "draft_stale",
  /** A draft still holds conflict markers. */
  "draft_conflicts",
  /** A draft is a file the `.gitignore` of the project leaves out, and the branch does not track. */
  "draft_ignored",
  /** A draft looks like it holds a secret: `findings` say where; sent again with `acceptSecrets`. */
  "secrets_found",
  /** The branch is the one of a protected environment: read only in the tool. */
  "branch_protected",
  /** The default branch is never deleted: the repository starts from it. */
  "default_branch",
  /** An environment runs the branch: it changes branch first. */
  "branch_of_environment",
  /** The branch has commits no other branch has: deleted only when told so. */
  "branch_not_merged",
  /** The history of the migrations is not as the tool knows it: it repairs none of it. */
  "migrations_unreadable",
  /** The migrations that block Dev are not those asked to go, or a deploy may be applying them. */
  "migrations_changed",
  "fix_refused",
  /** An environment the tool does not deploy may have applied a migration asked to go. */
  "migrations_elsewhere",
  /** The title of a commit does not follow the convention of the project. */
  "commit_convention",
  /** A file a draft would create is on the branch already, or has a draft. */
  "file_exists",
  /** The draft a text was typed over was saved since, elsewhere: another tab, or someone else. */
  "draft_changed",
  /** The executor has no Postgres or no Valkey to make the bases of Dev in. */
  "dev_unavailable",
  /** Merging conflicts, in the files of `paths` (ADR 0029). */
  "merge_conflict",
  /** Two branches with no commit in common: never merged. */
  "unrelated_histories",
  /** The target has every commit of the source: nothing to merge. */
  "up_to_date",
  /** The remote refused a push: a protected branch, a hook. */
  "remote_refused",
  /** The token may not write the workflow files of GitHub Actions. */
  "remote_workflows",
  /** The migration of the last change of the tables of the source is being written: wait for it. */
  "migration_writing",
  /** It could not be written, and the target is the branch of a protected environment. */
  "migration_unwritten",
  /** The source still holds conflict marks (an update of an extension): settle them first. */
  "conflict_marks_left",
  /** The formatter cannot read the code: `said` is why, in its own words. */
  "unformatted",
  /** Code nested too deep for the formatter. */
  "too_nested",
  /** The formatter did not start, or did not answer in time. */
  "formatter_unavailable",
  /**
   * Asked with an API key, and held by warnings only a person may go past: `warnings` say which
   * (ADR 0111).
   */
  "confirmation_required",
  /** What a person authorised is no longer what would be done: it is asked again (ADR 0111). */
  "confirmation_stale",
  /**
   * Asked with an API key before the checks of the code ended: they are run first, or waited for
   * when `jobId` gives the ones that run.
   */
  "checks_needed",
] as const;

export const repositoryProblemSchema = z.enum(REPOSITORY_PROBLEMS);

/**
 * What holds an action asked with an API key until a person looks at it (ADR 0111): the API reads
 * it itself, whatever the caller says it checked.
 */
export const heldWarningSchema = z.discriminatedUnion("kind", [
  /** The migrations a merge brings may fail on the rows already there, or lose data. */
  z.object({ kind: z.literal("migrations"), warnings: z.array(migrationWarningSchema).min(1) }),
  /** The checks of the code did not pass: the job that says why, and the step it stopped on. */
  z.object({ kind: z.literal("checks_failed"), jobId: z.uuid(), step: z.string().optional() }),
  /** The drafts look like they hold a secret. */
  z.object({ kind: z.literal("secrets"), findings: z.array(secretFindingSchema).min(1) }),
  /** Dev is held: the migration of its branch could not be written. */
  z.object({ kind: z.literal("migration_unwritten") }),
  /** What the assistant that asks says it found, in its words: the API did not read it. */
  z.object({ kind: z.literal("reported"), problems: z.array(z.string()).min(1) }),
]);
export type HeldWarning = z.infer<typeof heldWarningSchema>;

export const repositoryErrorSchema = z.object({
  statusCode: z.int(),
  problem: repositoryProblemSchema,
  message: z.string(),
  /** The files a merge conflicts in (`merge_conflict`). */
  paths: z.array(z.string()).optional(),
  /**
   * The words of another, shown as they are: of the host that refused (`host_forbidden`,
   * `host_refused`, ADR 0029), or of the formatter (`unformatted`). Of `commit_convention`, the
   * regular expression of the project, when it has one.
   */
  said: z.string().optional(),
  /** Where a commit looks like it holds a secret (`secrets_found`). */
  findings: z.array(secretFindingSchema).optional(),
  /** What only a person may go past (`confirmation_required`). */
  warnings: z.array(heldWarningSchema).optional(),
  /** The request a person answers in the console (`confirmation_required`), when it was asked. */
  confirmationId: z.uuid().optional(),
  /** The checks that run already (`checks_needed`). */
  jobId: z.uuid().optional(),
});

export type RepositoryProblem = z.infer<typeof repositoryProblemSchema>;
