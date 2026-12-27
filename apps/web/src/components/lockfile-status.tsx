import { useQueryClient } from "@tanstack/react-query";
import { CircleX, LoaderCircle, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  getListJobsQueryKey,
  getReadRepositoryFileQueryKey,
  getReadRepositoryFilesQueryKey,
  getReadRepositoryTreeQueryKey,
  startLockfile,
  useListJobs,
} from "#src/api/generated/api";
import { BadgeRun, BadgeSummary } from "#src/components/activity-menu";
import { FormError } from "#src/components/form";
import { JobBadge } from "#src/components/job-badge";
import { JobDialog } from "#src/components/job-dialog";
import { currentStep, running, stepAt } from "#src/components/job-words";
import { repositoryRefusal } from "#src/components/repository-settings";
import { Button } from "#src/components/ui/button";
import { useCanWrite } from "#src/lib/rights";

/**
 * The lockfile of the branch, which the tool writes and commits after a commit that changed a
 * package.json, in the header of the editor while it is written and when it could not be: until it
 * is, every install refuses the branch, its checks and Dev with it, and what they say of it sends
 * to a terminal. Nothing once it is written.
 */
export function LockfileStatus({ projectId, branch }: { projectId: string; branch: string }) {
  const { t } = useTranslation("checks");
  const jobs = useListJobs(
    projectId,
    { branch, kind: "lockfile" },
    {
      query: {
        refetchInterval: (query) => (running(query.state.data?.jobs[0]) ? 2000 : false),
      },
    },
  );
  // The checks install the packages: one that passed after the lockfile failed shows it is not
  // behind any more (a merge, or a push from elsewhere, wrote it), whatever its job says (G48).
  const checks = useListJobs(projectId, { branch, kind: "checks" });
  const canWrite = useCanWrite();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [starting, setStarting] = useState(false);
  const [failure, setFailure] = useState<string>();
  const latest = jobs.data?.jobs[0];
  const checked = checks.data?.jobs[0];
  // A lockfile written commits it: the explorer and the files open read the branch again, as
  // they keep a read 30 s and showed pnpm-lock.yaml only once the page was reloaded (#459). The
  // first one seen changes nothing: it was there when they were read.
  const read = jobs.data !== undefined;
  const written = latest?.status === "passed" ? latest.id : undefined;
  // Null until the jobs are first read.
  const seen = useRef<string | undefined | null>(null);
  useEffect(() => {
    if (!read || written === seen.current) return;
    const first = seen.current === null;
    seen.current = written;
    if (first || written === undefined) return;
    for (const key of [
      getReadRepositoryTreeQueryKey(projectId),
      getReadRepositoryFilesQueryKey(projectId),
      getReadRepositoryFileQueryKey(projectId),
    ]) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  }, [read, written, queryClient, projectId]);
  // A read that fails says nothing: the checks beside read the same route, and say it.
  if (latest === undefined || latest.status === "passed") return null;
  if (
    latest.status === "failed" &&
    checked?.status === "passed" &&
    new Date(checked.createdAt) > new Date(latest.endedAt ?? latest.createdAt)
  ) {
    return null;
  }

  const runAgain = async () => {
    setFailure(undefined);
    setStarting(true);
    try {
      await startLockfile(projectId, { branch });
      await queryClient.invalidateQueries({ queryKey: getListJobsQueryKey(projectId) });
    } catch (error) {
      setFailure(repositoryRefusal(error));
      setShown(true);
    } finally {
      setStarting(false);
    }
  };
  const busy = running(latest);
  const message = busy ? t("packages.runningAt", { step: stepAt(latest) }) : t("packages.outdated");
  return (
    <>
      <JobBadge
        row={{
          title: busy ? t("packages.running") : t("packages.failed"),
          detail: busy ? currentStep(latest) : message,
          ...(busy
            ? { running: true }
            : {
                action: {
                  label: t("packages.retry"),
                  onPress: () => void runAgain(),
                  disabled: starting,
                },
              }),
          order: 3,
        }}
        tone={busy ? "neutral" : "danger"}
        icon={
          busy ? <LoaderCircle aria-hidden className="animate-spin" /> : <CircleX aria-hidden />
        }
        word={busy ? t("packages.running") : t("packages.failed")}
        message={message}
        label={t("packages.ofBranch", { branch })}
        open={shown}
        onOpenChange={setShown}
        trigger={trigger}
        className="w-80"
      >
        <BadgeSummary>
          <p>{message}</p>
        </BadgeSummary>
        {!busy && <p className="text-muted-foreground">{t("packages.why")}</p>}
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-1.5 text-xs"
            aria-label={t("packages.details")}
            onClick={() => {
              setShown(false);
              setOpen(true);
            }}
          >
            {t("details")}
          </Button>
          {!busy && canWrite && (
            <BadgeRun>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-1.5 text-xs"
                aria-label={t("packages.runAgain")}
                disabled={starting}
                onClick={() => void runAgain()}
              >
                <Play aria-hidden /> {t("runAgain")}
              </Button>
            </BadgeRun>
          )}
        </div>
        <FormError message={failure} size="inherit" />
      </JobBadge>
      {busy && (
        <span role="status" className="sr-only">
          {message}
        </span>
      )}
      <JobDialog
        job={latest}
        open={open}
        onOpenChange={setOpen}
        finalFocus={trigger}
        title={
          <Trans
            t={t}
            i18nKey="packages.ofCode"
            values={{ branch }}
            components={{ code: <code className="font-mono" /> }}
          />
        }
      />
    </>
  );
}
