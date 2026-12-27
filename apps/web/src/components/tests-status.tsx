import { useQueryClient } from "@tanstack/react-query";
import { CircleX, FlaskConical, LoaderCircle, Play, RefreshCw } from "lucide-react";
import { useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { getListJobsQueryKey, startTests, useListJobs } from "#src/api/generated/api";
import type { Job } from "#src/api/generated/api.schemas";
import { BadgeRun, BadgeSummary } from "#src/components/activity-menu";
import { FormError } from "#src/components/form";
import { FailedDetail, JobBadge } from "#src/components/job-badge";
import { JobDialog } from "#src/components/job-dialog";
import { currentStep, running } from "#src/components/job-words";
import { Loading } from "#src/components/load-state";
import { repositoryRefusal } from "#src/components/repository-settings";
import { JobStatusIcon } from "#src/components/status";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { WritersOnly } from "#src/components/writers-only";

/** The step that failed, as a sentence ends with it; none when the job is not at fault there. */
const failedAt = (job: Job, name: (step: Job["steps"][number]["name"]) => string) => {
  const step = job.steps.find((item) => item.status === "failed");
  return step && name(step.name).toLowerCase();
};

/**
 * Tests that could not run for want of a database: where the tool has none to give (ADR 0042), so this
 * says nothing wrong of the code, and read as « Tests failed ».
 */
const noDatabase = (job: Job) =>
  job.steps.some(
    (step) =>
      step.name === "tests" &&
      step.status === "failed" &&
      step.output.includes("Invalid environment variables") &&
      step.output.includes("DATABASE_URL") &&
      // A test that failed beside them is a fault of the code all the same.
      !step.output.includes("AssertionError"),
  );

/**
 * The tests of the branch (ADR 0042), next to its checks in the header of the editor: the latest
 * job, read again while it runs, a button to run them, and its steps with what they wrote in a
 * dialog. They run on what is committed, which the popover says.
 */
export function TestsStatus({ projectId, branch }: { projectId: string; branch: string }) {
  const { t } = useTranslation(["checks", "common"]);
  const queryClient = useQueryClient();
  const query = { branch, kind: "tests" } as const;
  // The kind is asked of the API and kept here too: a list that is not filtered must not pass the
  // checks for the tests.
  const latestOf = (list: { jobs: Job[] } | undefined) =>
    list?.jobs.find((job) => job.kind === "tests");
  const jobs = useListJobs(projectId, query, {
    query: { refetchInterval: (state) => (running(latestOf(state.state.data)) ? 2000 : false) },
  });
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [failure, setFailure] = useState<string>();
  const [starting, setStarting] = useState(false);
  const latest = latestOf(jobs.data);

  const run = async () => {
    setFailure(undefined);
    setStarting(true);
    try {
      await startTests(projectId, { branch });
      await queryClient.invalidateQueries({ queryKey: getListJobsQueryKey(projectId, query) });
    } catch (error) {
      setFailure(repositoryRefusal(error));
      // Pressed from its row, folded: what the tool refused is in what it unfolds.
      setShown(true);
    } finally {
      setStarting(false);
    }
  };

  const stepNames = (name: Job["steps"][number]["name"]) => t(`checks:steps.${name}`);
  const badge =
    jobs.data === undefined
      ? jobs.isPending
        ? {
            tone: "neutral" as const,
            icon: <LoaderCircle aria-hidden className="animate-spin" />,
            message: t("tests.loading"),
          }
        : {
            tone: "warning" as const,
            icon: <FlaskConical aria-hidden />,
            word: t("tests.unreadable"),
            message: t("common:labelled", {
              label: t("tests.unreadable"),
              text: repositoryRefusal(jobs.error),
            }),
          }
      : latest === undefined
        ? {
            tone: "neutral" as const,
            icon: <FlaskConical aria-hidden />,
            word: t("tests.unrun.word"),
            message: t("tests.unrun.message"),
          }
        : running(latest)
          ? {
              tone: "neutral" as const,
              icon: <LoaderCircle aria-hidden className="animate-spin" />,
              word: t("tests.running.word"),
              message: t("tests.running.message", {
                step: stepNames(
                  latest.steps.find((step) => step.status === "running")?.name ?? "checkout",
                ).toLowerCase(),
              }),
            }
          : latest.status === "passed"
            ? {
                tone: "ok" as const,
                icon: <FlaskConical aria-hidden />,
                message: t("tests.passed"),
              }
            : noDatabase(latest)
              ? {
                  tone: "neutral" as const,
                  icon: <FlaskConical aria-hidden />,
                  word: t("tests.noDatabase.word"),
                  message: t("tests.noDatabase.message"),
                }
              : {
                  tone: "danger" as const,
                  icon: <CircleX aria-hidden />,
                  word: t("tests.failed.word"),
                  message: t("tests.failed.at", { step: failedAt(latest, stepNames) ?? "" }),
                };

  const act = (label: string) => ({ label, onPress: () => void run(), disabled: starting });
  const row =
    jobs.data === undefined
      ? { title: badge.message }
      : latest === undefined
        ? { title: t("tests.unrun.title"), detail: t("tests.none"), action: act(t("tests.start")) }
        : running(latest)
          ? { title: t("tests.running.word"), detail: currentStep(latest), running: true }
          : latest.status === "passed"
            ? { title: t("tests.passed"), detail: <Time value={latest.endedAt} /> }
            : noDatabase(latest)
              ? { title: t("tests.noDatabase.word"), detail: t("tests.noDatabase.message") }
              : {
                  title: t("tests.failed.word"),
                  detail: <FailedDetail job={latest} />,
                  action: act(t("runAgain")),
                };
  return (
    <>
      <JobBadge
        {...badge}
        row={{ ...row, order: 2 }}
        label={t("tests.ofBranch", { branch })}
        open={shown}
        onOpenChange={setShown}
        trigger={trigger}
        className="w-80"
      >
        {jobs.data === undefined ? (
          jobs.isPending ? (
            <Loading>{t("tests.loading")}</Loading>
          ) : (
            <>
              <FormError
                size="inherit"
                message={
                  <>
                    {t("tests.loadFailed")} {repositoryRefusal(jobs.error)}
                  </>
                }
              />
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-1.5 text-xs"
                  onClick={() => void jobs.refetch()}
                >
                  <RefreshCw aria-hidden /> {t("common:actions.retry")}
                </Button>
              </div>
            </>
          )
        ) : (
          <>
            <BadgeSummary>
              <div className="flex items-center gap-1.5">
                {latest === undefined ? (
                  <span className="text-muted-foreground">{t("tests.none")}</span>
                ) : running(latest) ? (
                  <>
                    <JobStatusIcon state="running" className="size-3.5" />
                    <span>{badge.message}</span>
                  </>
                ) : latest.status === "passed" ? (
                  <>
                    <JobStatusIcon state="passed" className="size-3.5" />
                    <span>
                      {t("tests.passed")} <Time value={latest.endedAt} />
                    </span>
                  </>
                ) : noDatabase(latest) ? (
                  <span className="text-muted-foreground">{badge.message}</span>
                ) : (
                  <>
                    <JobStatusIcon state="failed" className="size-3.5" />
                    <span>{badge.message}</span>
                  </>
                )}
              </div>
            </BadgeSummary>
            <p className="text-muted-foreground">{t("tests.takes")}</p>
            <div className="flex gap-1">
              {latest !== undefined && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-1.5 text-xs"
                  onClick={() => {
                    setShown(false);
                    setOpen(true);
                  }}
                >
                  {t("details")}
                </Button>
              )}
              <BadgeRun>
                <WritersOnly>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 px-1.5 text-xs"
                    disabled={starting || running(latest)}
                    onClick={() => void run()}
                  >
                    <Play aria-hidden /> {latest === undefined ? t("tests.run") : t("runAgain")}
                  </Button>
                </WritersOnly>
              </BadgeRun>
            </div>
            <FormError message={failure} size="inherit" />
          </>
        )}
      </JobBadge>
      {latest !== undefined && running(latest) && (
        <span role="status" className="sr-only">
          {badge.message}
        </span>
      )}
      {latest !== undefined && (
        <JobDialog
          job={latest}
          open={open}
          onOpenChange={setOpen}
          finalFocus={trigger}
          title={
            <Trans
              t={t}
              i18nKey="tests.ofCode"
              values={{ branch }}
              components={{ code: <code className="font-mono" /> }}
            />
          }
        />
      )}
    </>
  );
}
