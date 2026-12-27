import { CommandError } from "#src/command";
import { messageOf } from "#src/failures";
import { type Job, tail } from "#src/jobs";

/** A migrations job as a restart leaves it: nothing written of the tables of `head`. */
export const interrupted = (job: Job, head: string): Job => ({
  ...job,
  commit: head,
  status: "failed",
  startedAt: job.createdAt,
  endedAt: job.createdAt,
  steps: job.steps.map((step, at) => ({
    ...step,
    status: "skipped",
    ...(at === 0 && { output: "The tool restarted before this migration was written\n" }),
  })),
});

/**
 * The git index of a checkout's folder, next to it. No folder of a branch takes that name: a `~`
 * in it stands for a `/` of the branch name, and no part of a branch name starts with `.`.
 */
export function indexFile(folder: string) {
  return `${folder}~.index`;
}

/** What a step that threw shows: the end of what its command wrote, then why it was stopped. */
export function failureOutput(error: unknown) {
  if (error instanceof CommandError && error.reason !== "exit") {
    const written = tail(`${error.stdout}${error.stderr}`);
    const separator = written === "" || written.endsWith("\n") ? "" : "\n";
    return `${written}${separator}Stopped: ${error.message}`;
  }
  return messageOf(error);
}
