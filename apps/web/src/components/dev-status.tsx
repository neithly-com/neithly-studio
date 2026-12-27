import { Link } from "@tanstack/react-router";
import { CirclePause, CircleX, LoaderCircle } from "lucide-react";
import { useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { useReadDev } from "#src/api/generated/api";
import type { Project } from "#src/api/generated/api.schemas";
import { BadgeSummary } from "#src/components/activity-menu";
import { ActivityNote } from "#src/components/activity-note";
import { blockingMigration, RemoveMigrationsDialog } from "#src/components/blocking-migrations";
import { JobBadge } from "#src/components/job-badge";
import { JobDialog } from "#src/components/job-dialog";
import { currentStep, failedStepOf, running, stepAt } from "#src/components/job-words";
import { Button } from "#src/components/ui/button";
import { textLink } from "#src/components/ui/text-link";
import { WritersOnly } from "#src/components/writers-only";
import { overviewLink } from "#src/lib/links";
import { cn } from "#src/lib/utils";

/**
 * The deploy of Dev (ADR 0020) that a commit of its branch starts, in the header of the editor
 * when it fails, and while it runs: with a file open, the checks and the migration of a commit
 * were green when its application did not start. Nothing when it passed: Dev runs the code.
 */
export function DevStatus({
  project,
  environment,
}: {
  project: Pick<Project, "id" | "slug">;
  environment: Pick<Project["environments"][number], "id" | "slug" | "name">;
}) {
  const { t } = useTranslation(["checks", "common"]);
  const dev = useReadDev(project.id, environment.id, {
    query: {
      refetchInterval: (query) => (running(query.state.data?.job) ? 2000 : 15_000),
    },
  });
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const [removing, setRemoving] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const job = dev.data?.job ?? undefined;
  // A read that fails says nothing here: the home of the editor and the page of Dev say it.
  if (job === undefined || job.status === "passed") {
    // Dev answers: a row of the menu says it, green. Nothing in a badge: it runs the code.
    const up = dev.data?.applications.filter((app) => app.status === "running").length ?? 0;
    return up > 0 ? (
      <ActivityNote
        order={5}
        tone="ok"
        title={environment.name}
        detail={t("deploy.up", { count: up })}
      />
    ) : null;
  }
  const held = job.held !== undefined;
  const word = running(job)
    ? t("deploy.running", { environment: environment.name })
    : held
      ? t("deploy.held", { environment: environment.name })
      : t("deploy.failed", { environment: environment.name });
  const blocking = running(job) ? undefined : blockingMigration(job);
  const at = running(job) ? stepAt(job) : held ? t("deploy.heldWhy") : failedStepOf(job);
  const message = at === undefined ? word : t("common:labelled", { label: word, text: at });
  return (
    <>
      <JobBadge
        row={{
          title: word,
          ...(at !== undefined && { detail: running(job) ? currentStep(job) : at }),
          ...(running(job) && { running: true }),
          order: 5,
        }}
        tone={running(job) ? "neutral" : held ? "warning" : "danger"}
        icon={
          running(job) ? (
            <LoaderCircle aria-hidden className="animate-spin" />
          ) : held ? (
            <CirclePause aria-hidden />
          ) : (
            <CircleX aria-hidden />
          )
        }
        word={word}
        message={message}
        label={t("deploy.of", { environment: environment.name })}
        open={shown}
        onOpenChange={setShown}
        trigger={trigger}
        className="w-80"
      >
        <BadgeSummary>
          <p>{message}.</p>
        </BadgeSummary>
        {/* What the row, which says the state itself, still has to say. */}
        {(held || (!running(job) && dev.data?.commit != null)) && (
          <p>
            {!running(job) &&
              dev.data?.commit != null &&
              t("deploy.codeBefore", { environment: environment.name })}
            {held && ` ${t("deploy.heldUntil")}`}
          </p>
        )}
        {blocking !== undefined && (
          <>
            <div className="flex flex-col gap-1 text-muted-foreground">
              <p>
                <Trans
                  t={t}
                  i18nKey="blocking.why"
                  values={{ name: blocking, environment: environment.name }}
                  components={{ code: <code className="font-mono break-all" /> }}
                />
              </p>
              <ul className="list-disc ps-5">
                <li>{t("blocking.whyData")}</li>
                <li>{t("blocking.whySql")}</li>
                <li>{t("blocking.whyRemove")}</li>
              </ul>
            </div>
            <div>
              <WritersOnly>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => {
                    setShown(false);
                    setRemoving(true);
                  }}
                >
                  {t("blocking.open")}
                </Button>
              </WritersOnly>
            </div>
          </>
        )}
        <div className="flex items-center gap-1">
          {/* Held, it ran no step: what there is to do is in the badge of the migration. */}
          {!held && (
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
          <Link
            {...overviewLink({ project: project.slug, environment: environment.slug })}
            className={cn("px-1.5", textLink)}
          >
            {t("open", { name: environment.name })}
          </Link>
        </div>
      </JobBadge>
      <JobDialog
        job={job}
        open={open}
        onOpenChange={setOpen}
        finalFocus={trigger}
        title={
          <Trans
            t={t}
            i18nKey="deploy.ofCode"
            values={{ branch: job.branch }}
            components={{ code: <code className="font-mono" /> }}
          />
        }
      />
      <RemoveMigrationsDialog
        projectId={project.id}
        branch={job.branch}
        environment={environment}
        open={removing}
        onOpenChange={setRemoving}
        finalFocus={trigger}
      />
    </>
  );
}
