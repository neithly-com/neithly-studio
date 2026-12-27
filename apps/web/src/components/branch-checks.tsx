import { useQueryClient } from "@tanstack/react-query";
import { CircleX, ListChecks, LoaderCircle, Play, RefreshCw, TriangleAlert } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  getListJobsQueryKey,
  startChecks,
  useListDrafts,
  useListJobs,
} from "#src/api/generated/api";
import { BadgeRun, BadgeSummary } from "#src/components/activity-menu";
import { FormError } from "#src/components/form";
import { FailedDetail, JobBadge } from "#src/components/job-badge";
import { JobDialog } from "#src/components/job-dialog";
import {
  currentStep,
  draftCount,
  failedText,
  failedTitle,
  passedText,
  running,
  runningText,
} from "#src/components/job-words";
import { Loading } from "#src/components/load-state";
import type { Tone } from "#src/components/project-status";
import { repositoryRefusal } from "#src/components/repository-settings";
import { JobStatusIcon } from "#src/components/status";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { WritersOnly } from "#src/components/writers-only";
import { useCanWrite } from "#src/lib/rights";

/**
 * The checks of the branch, the CI of the tool (ADR 0019), in the header of the editor: the
 * latest job, read again while it runs; under its badge, its state, a button to run them again,
 * and its steps with what they wrote in a dialog.
 */
export function ChecksStatus({ projectId, branch }: { projectId: string; branch: string }) {
  const { t } = useTranslation(["checks", "common"]);
  const queryClient = useQueryClient();
  const jobs = useListJobs(
    projectId,
    { branch },
    {
      query: {
        refetchInterval: (query) => (running(query.state.data?.jobs[0]) ? 2000 : false),
      },
    },
  );
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [failure, setFailure] = useState<string>();
  const [starting, setStarting] = useState(false);
  const canWrite = useCanWrite();
  const latest = jobs.data?.jobs[0];
  // The drafts of the branch, as the editor reads them (the same query): « Vérifier » checks them
  // with the commit (the owner, 2026-12-13), and a result says when they changed since.
  const drafts = useListDrafts(projectId, { branch }, { query: { staleTime: 10_000 } });
  const now = drafts.data?.drafts;
  const takes =
    now === undefined
      ? undefined
      : now.length === 0
        ? t("takes.commit")
        : t("takes.drafts", { drafts: draftCount(now.length) });
  const savedAt = Math.max(0, ...(now ?? []).map((draft) => Date.parse(draft.updatedAt)));
  const changed =
    latest?.drafts === undefined
      ? now !== undefined && now.length > 0
      : now !== undefined &&
        (now.length !== latest.drafts.count || savedAt > Date.parse(latest.drafts.savedAt));
  const hint =
    takes === undefined || running(latest)
      ? undefined
      : latest === undefined
        ? now?.length
          ? t("hint.first", { takes })
          : undefined
        : !changed
          ? undefined
          : latest.drafts === undefined
            ? t("hint.commitOnly", { takes })
            : t("hint.changed", { takes });

  const run = async () => {
    setFailure(undefined);
    setStarting(true);
    try {
      await startChecks(projectId, { branch, drafts: true });
      await queryClient.invalidateQueries({
        queryKey: getListJobsQueryKey(projectId, { branch }),
      });
    } catch (error) {
      setFailure(repositoryRefusal(error));
      // Pressed from its row, folded: what the tool refused is in what it unfolds.
      setShown(true);
    } finally {
      setStarting(false);
    }
  };

  // The jobs first: a later read that fails keeps them. Without them, reading or failed is not
  // « none ».
  const badge: { tone: Tone; icon: ReactNode; word?: string; message: string } =
    jobs.data === undefined
      ? jobs.isPending
        ? {
            tone: "neutral",
            icon: <LoaderCircle aria-hidden className="animate-spin" />,
            message: t("loading"),
          }
        : {
            tone: "warning",
            icon: <TriangleAlert aria-hidden />,
            word: t("unreadable"),
            message: t("common:labelled", {
              label: t("unreadable"),
              text: repositoryRefusal(jobs.error),
            }),
          }
      : latest === undefined
        ? {
            tone: "neutral",
            icon: <ListChecks aria-hidden />,
            word: t("unchecked.word"),
            message: t("unchecked.message"),
          }
        : running(latest)
          ? {
              tone: "neutral",
              icon: <LoaderCircle aria-hidden className="animate-spin" />,
              word: t("running.word"),
              message: runningText(latest),
            }
          : latest.status === "passed"
            ? {
                tone: "ok",
                icon: <ListChecks aria-hidden />,
                message: passedText(latest),
              }
            : {
                tone: "danger",
                icon: <CircleX aria-hidden />,
                word: t("failed.alone"),
                message: failedText(latest),
              };
  const act = (label: string) => ({ label, onPress: () => void run(), disabled: starting });
  const row =
    jobs.data === undefined
      ? { title: badge.message }
      : latest === undefined
        ? { title: t("unchecked.title"), detail: t("none"), action: act(t("check")) }
        : running(latest)
          ? { title: t("running.word"), detail: currentStep(latest), running: true }
          : latest.status === "passed"
            ? { title: badge.message, detail: <Time value={latest.endedAt} /> }
            : {
                title: failedTitle(latest),
                detail: <FailedDetail job={latest} />,
                action: act(t("runAgain")),
              };
  return (
    <>
      <JobBadge
        {...badge}
        row={{ ...row, order: 1 }}
        label={t("ofBranch", { branch })}
        open={shown}
        onOpenChange={setShown}
        trigger={trigger}
        className="w-80"
      >
        {jobs.data === undefined ? (
          jobs.isPending ? (
            <Loading>{t("loading")}</Loading>
          ) : (
            <>
              <FormError
                size="inherit"
                message={
                  <>
                    {t("loadFailed")} {repositoryRefusal(jobs.error)}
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
                  <span className="text-muted-foreground">{t("none")}</span>
                ) : running(latest) ? (
                  <>
                    <JobStatusIcon state="running" className="size-3.5" />
                    <span>{runningText(latest)}</span>
                  </>
                ) : latest.status === "passed" ? (
                  <>
                    <JobStatusIcon state="passed" className="size-3.5" />
                    <span>
                      {passedText(latest)} <Time value={latest.endedAt} />
                    </span>
                  </>
                ) : (
                  <>
                    <JobStatusIcon state="failed" className="size-3.5" />
                    <span>{failedText(latest)}</span>
                  </>
                )}
              </div>
            </BadgeSummary>
            {hint !== undefined && canWrite && <p className="text-muted-foreground">{hint}</p>}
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
                    <Play aria-hidden /> {latest === undefined ? t("check") : t("runAgain")}
                  </Button>
                </WritersOnly>
              </BadgeRun>
            </div>
            <FormError message={failure} size="inherit" />
          </>
        )}
      </JobBadge>
      {/* Said as it runs, the popover closed too, as the line in the explorer said it. */}
      {latest !== undefined && running(latest) && (
        <span role="status" className="sr-only">
          {runningText(latest)}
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
              i18nKey="ofCode"
              values={{ branch }}
              components={{ code: <code className="font-mono" /> }}
            />
          }
        />
      )}
    </>
  );
}
