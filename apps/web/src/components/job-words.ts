import type { Job } from "#src/api/generated/api.schemas";
import { i18n } from "#src/i18n/i18n";
import { wordsOf } from "#src/i18n/words";

// What a job of the branch says of itself, in words: its steps, and where it is at. Shared by the
// badge of each kind of job, the row it is in the Activity menu, and the pages that read it.

export const STEP_NAMES = wordsOf<Job["steps"][number]["name"]>(
  [
    "checkout",
    "install",
    "checks",
    "tests",
    "build",
    "database",
    "migrate",
    "start",
    "generate",
    "lock",
    "commit",
  ],
  (step) => i18n.t(`checks:steps.${step}`),
);

/** A step of a job in words: what is committed is not the same for each kind of job. */
export const stepName = (job: Job, step: Job["steps"][number]["name"]) =>
  job.kind === "lockfile" && step === "commit"
    ? i18n.t("checks:packages.commit")
    : STEP_NAMES[step];

/** A number of drafts, as a sentence counts them. */
export const draftCount = (count: number) => i18n.t("checks:drafts", { count });

/** What the checks are at, with the drafts they took besides their commit. */
export const runningText = (job: Job) =>
  job.drafts
    ? i18n.t("checks:running.withDrafts", {
        drafts: draftCount(job.drafts.count),
        step: stepAt(job),
      })
    : i18n.t("checks:running.alone", { step: stepAt(job) });

export const passedText = (job: Job) =>
  job.drafts
    ? i18n.t("checks:passed.withDrafts", { drafts: draftCount(job.drafts.count) })
    : i18n.t("checks:passed.alone");

/** That the checks failed, and the step that did when one is known. */
export function failedText(job: Job) {
  const step = failedStepOf(job);
  const drafts = job.drafts && draftCount(job.drafts.count);
  if (step === undefined) {
    return drafts ? i18n.t("checks:failed.withDrafts", { drafts }) : i18n.t("checks:failed.alone");
  }
  return drafts
    ? i18n.t("checks:failed.withDraftsAt", { drafts, step })
    : i18n.t("checks:failed.aloneAt", { step });
}

/** The step a job failed at, as a sentence ends with it. */
export function failedStepOf(job: Job) {
  const failed = job.steps.find((step) => step.status === "failed");
  return failed && stepName(job, failed.name).toLowerCase();
}

/** The step a job failed at, by its name: the detail of its row. */
export function failedStepName(job: Job) {
  const failed = job.steps.find((step) => step.status === "failed");
  return failed && stepName(job, failed.name);
}

/** A job that has not ended yet: its page reads it again. */
export const running = (job: Job | null | undefined) =>
  job?.status === "queued" || job?.status === "running";

/** The step a job is at, by its name. */
export const currentStep = (job: Job) =>
  stepName(job, job.steps.find((step) => step.status === "running")?.name ?? "checkout");

/** The step a job is at, as a sentence ends with it. */
export const stepAt = (job: Job) => currentStep(job).toLowerCase();

/** The name of checks that failed, as their row says it: the drafts they took are told too. */
export const failedTitle = (job: Job) =>
  job.drafts
    ? i18n.t("checks:failed.withDrafts", { drafts: draftCount(job.drafts.count) })
    : i18n.t("checks:failed.alone");
