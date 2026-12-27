import { Dialog } from "@base-ui/react/dialog";
import type { ReactNode, RefObject } from "react";
import { Trans, useTranslation } from "react-i18next";

import type { Job } from "#src/api/generated/api.schemas";
import { AnsiText } from "#src/components/ansi-text";
import { draftCount, stepName } from "#src/components/job-words";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { DialogActions, DialogShell } from "#src/components/ui/dialog";
import { Summary } from "#src/components/ui/disclosure";
import { i18n } from "#src/i18n/i18n";
import { wordsOf } from "#src/i18n/words";
import { cn } from "#src/lib/utils";

const STEP_STATES = wordsOf<Job["steps"][number]["status"]>(
  ["pending", "running", "passed", "failed", "skipped"],
  (state) => i18n.t(`checks:states.${state}`),
);

/** The step that failed first, then the others in their order: what went wrong is read first. */
function inOrderOfInterest(steps: Job["steps"]) {
  const failed = steps.find((step) => step.status === "failed");
  return failed === undefined ? steps : [failed, ...steps.filter((step) => step !== failed)];
}

const MOST_LINES = 12;

/**
 * What a failed step says went wrong: the end of its output, where a tool says why it stopped
 * (the errors of the compiler, the summary of the tests, what drizzle-kit could not tell). Picking
 * the lines that name an error was tried and dropped: it kept the error and lost the lines that
 * explain it. The whole output stays one click away.
 */
export function lastLines(output: string) {
  const lines = output.split("\n").filter((line) => line.trim() !== "");
  // A short output is its own excerpt: it is shown once, as it was, not twice.
  return lines.length > MOST_LINES ? lines.slice(-MOST_LINES).join("\n") : undefined;
}

/** The steps of a job, each with what it wrote, in a dialog. */
export function JobDialog({
  job,
  open,
  onOpenChange,
  title,
  finalFocus,
}: {
  job: Job;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** What takes the focus once it closes, when what opened it is gone. */
  finalFocus?: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation(["checks", "common"]);
  const failedStep = job.steps.find((step) => step.status === "failed");
  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      finalFocus={finalFocus}
      className="flex max-h-[min(calc(100dvh-2rem),48rem)] w-[min(calc(100vw-2rem),56rem)] max-w-none flex-col gap-3 p-5"
    >
      <div className="flex flex-wrap items-baseline gap-x-2">
        <Dialog.Title className="text-base font-semibold">{title}</Dialog.Title>
        {/* Beside the title, not in it: the dialog keeps its name, and says where it failed. */}
        {failedStep !== undefined && (
          <span className="text-sm font-medium text-destructive">
            {t("job.failedAt", { step: stepName(job, failedStep.name) })}
          </span>
        )}
      </div>
      <Dialog.Description className="text-sm text-muted-foreground">
        {job.commit ? (
          <Trans
            t={t}
            i18nKey={job.drafts ? "job.startedWithDrafts" : "job.started"}
            values={{
              commit: job.commit.slice(0, 7),
              drafts: job.drafts && draftCount(job.drafts.count),
            }}
            components={{
              code: <code className="font-mono" />,
              when: <Time value={job.createdAt} />,
            }}
          />
        ) : (
          t("job.waiting")
        )}
      </Dialog.Description>
      <ol className="flex min-h-0 flex-col gap-3 overflow-auto">
        {inOrderOfInterest(job.steps).map((step) => {
          const line = (
            <span className="text-sm">
              <Trans
                t={t}
                i18nKey={step.exitCode ? "job.stepWithCode" : "job.step"}
                values={{
                  step: stepName(job, step.name),
                  state: STEP_STATES[step.status],
                  code: String(step.exitCode),
                }}
                components={{
                  name: <span className="font-medium" />,
                  state: (
                    <span
                      className={cn(
                        step.status === "failed" && "text-destructive",
                        step.status === "passed" && "text-status-completed",
                      )}
                    />
                  ),
                }}
              />
            </span>
          );
          const log = (
            <pre className="max-h-64 overflow-auto rounded-md border bg-muted/40 p-2 font-mono text-xs whitespace-pre-wrap">
              <AnsiText text={step.output} />
            </pre>
          );
          if (step.output === "") {
            return (
              <li key={step.name} className="flex flex-col gap-1">
                {line}
              </li>
            );
          }
          // A step that passed is one line, its log one click away: the useful one is the step
          // that failed, with its errors first.
          if (step.status === "passed") {
            return (
              <li key={step.name}>
                <details className="group rounded-lg border px-2.5 py-2">
                  <Summary className="cursor-pointer items-center">{line}</Summary>
                  <div className="mt-2">{log}</div>
                </details>
              </li>
            );
          }
          const errors = step.status === "failed" ? lastLines(step.output) : undefined;
          return (
            <li key={step.name} className="flex flex-col gap-1">
              {line}
              {errors !== undefined && (
                <pre
                  role="group"
                  aria-label={t("job.errors", { step: stepName(job, step.name) })}
                  className="max-h-48 overflow-auto rounded-md border border-l-2 border-destructive/40 border-l-destructive bg-destructive/10 p-2 font-mono text-xs whitespace-pre-wrap"
                >
                  <AnsiText text={errors} />
                </pre>
              )}
              {errors === undefined ? (
                log
              ) : (
                <details className="group">
                  <Summary className="cursor-pointer items-center text-xs text-muted-foreground">
                    {t("job.fullLog")}
                  </Summary>
                  <div className="mt-2">{log}</div>
                </details>
              )}
            </li>
          );
        })}
      </ol>
      <DialogActions>
        <Dialog.Close render={<Button variant="ghost" />}>{t("common:actions.close")}</Dialog.Close>
      </DialogActions>
    </DialogShell>
  );
}
