import { Dialog } from "@base-ui/react/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { LoaderCircle, type LucideIcon, Server, TriangleAlert, Unplug } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  getListProjectsQueryKey,
  getReadEnvironmentHealthQueryKey,
  useReadDev,
} from "#src/api/generated/api";
import type { Environment, Project } from "#src/api/generated/api.schemas";
import { running } from "#src/components/checks-status";
import { DevDeployment } from "#src/components/dev-deployment";
import { guideLink } from "#src/components/guide/guide";
import { RetryButton, StateBlock } from "#src/components/load-state";
import { useEnvironmentHealth } from "#src/components/sidebar-place";
import { Button, buttonVariants } from "#src/components/ui/button";
import { DialogActions, DialogShell } from "#src/components/ui/dialog";
import { type Outage, type OutageKind, outageOf, problemSaid } from "#src/lib/environment";
import { codeWords } from "#src/lib/error-causes";
import {
  type EnvironmentPlace,
  environmentSettingsLink,
  overviewLink,
  projectEditorLink,
} from "#src/lib/links";
import { useCanWrite } from "#src/lib/rights";
import { cn } from "#src/lib/utils";

/** The icon and the colour of each outage, beside its word, wherever it is said. */
export const OUTAGE_LOOK: Record<OutageKind, { icon: LucideIcon; tone: string; spin?: boolean }> = {
  deploying: { icon: LoaderCircle, tone: "text-status-running", spin: true },
  offline: { icon: Unplug, tone: "text-status-failed" },
  unreadable: { icon: TriangleAlert, tone: "text-status-waiting" },
  none: { icon: Server, tone: "text-muted-foreground" },
};

/** The icon of an outage in its colour, the one under way turning. */
export function OutageIcon({ kind, className }: { kind: OutageKind; className?: string }) {
  const { icon: Icon, tone, spin } = OUTAGE_LOOK[kind];
  return <Icon aria-hidden className={cn(tone, spin && "motion-safe:animate-spin", className)} />;
}

/**
 * Whether the deploy of Dev runs, asked only while it does not answer (`wanted`): an environment
 * that answers serves the version before until the new one is up.
 */
export function useDeploying(
  projectId: string,
  environment: Pick<Environment, "id" | "deployedByTool"> | undefined,
  wanted: boolean,
  /**
   * False while what shows it is off screen: nothing is read then, but what was read stays, so a
   * deploy that runs does not end, to a reader of the page, because its card scrolled away.
   */
  watching = true,
) {
  const enabled = wanted && environment?.deployedByTool === true;
  const dev = useReadDev(projectId, environment?.id ?? "", {
    query: {
      enabled: enabled && watching,
      retry: false,
      refetchInterval: (query) => (running(query.state.data?.job) ? 2000 : 10_000),
    },
  });
  const deploying = enabled && running(dev.data?.job);
  // A deploy that ends starts its applications again: what did not answer is read at once.
  const queryClient = useQueryClient();
  const was = useRef(deploying);
  const environmentId = environment?.id;
  useEffect(() => {
    const ended = was.current && !deploying;
    was.current = deploying;
    if (!ended || environmentId === undefined) return;
    void queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() });
    void queryClient.invalidateQueries({
      queryKey: getReadEnvironmentHealthQueryKey(projectId, environmentId),
    });
  }, [deploying, queryClient, projectId, environmentId]);
  return deploying;
}

/**
 * The last deploy of Dev, when it failed: the version before keeps answering, so the health of
 * its applications alone says « Responding » about code that is no longer the branch's (test of
 * 2026-12-23, H15). Read every 30 s whatever the health says, as the other environments are.
 */
export function useFailedDeploy(
  projectId: string,
  environment: Pick<Environment, "id" | "deployedByTool"> | undefined,
) {
  const enabled = environment?.deployedByTool === true;
  const dev = useReadDev(projectId, environment?.id ?? "", {
    query: { enabled, retry: false, refetchInterval: 30_000 },
  });
  const job = dev.data?.job;
  if (!enabled || !job || job.kind !== "dev" || job.status !== "failed") return undefined;
  return { runs: dev.data?.commit ?? null, failed: job.commit, endedAt: job.endedAt };
}

/** The outage of the environment of a page, from its health. */
export function useOutage(
  place: EnvironmentPlace | undefined,
  environment: Environment | undefined,
) {
  const health = useEnvironmentHealth(place);
  // From the last check that answered: one that fails after it keeps the card, as it keeps a page.
  const found = outageOf(health.data, false);
  const deploying = useDeploying(place?.projectId ?? "", environment, found !== undefined);
  return { health, outage: found && outageOf(health.data, deploying) };
}

/** What the check says of an application that does not answer, short: the cause, then where. */
function causeOf(outage: Extract<Outage, { problem: unknown }>) {
  const { problem, message } = outage;
  if (problem === "refused") {
    return "ADMIN_API_KEY · HTTP 401";
  }
  if (problem === "closed") {
    return "ADMIN_API_KEY · HTTP 404";
  }
  const [, url, code] = /^(\S+) cannot be reached: (.+)$/.exec(message ?? "") ?? [];
  if (url === undefined || code === undefined || !URL.canParse(url)) {
    return message;
  }
  const words = codeWords(code) ?? code;
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} · ${new URL(url).host}`;
}

/** The deploy of Dev in a dialog, from a page that says it does not answer. */
function Deployment({ project, place }: { project: Project; place: EnvironmentPlace }) {
  const { t } = useTranslation(["environments", "common"]);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("outage.seeDeployment")}
      </Button>
      <DialogShell
        open={open}
        onOpenChange={setOpen}
        className="flex max-h-[min(calc(100dvh-2rem),48rem)] w-[min(calc(100vw-2rem),44rem)] max-w-none flex-col gap-3 overflow-y-auto p-5 text-left"
      >
        <Dialog.Title className="sr-only">{t("outage.seeDeployment")}</Dialog.Title>
        <DevDeployment
          projectId={place.projectId}
          projectSlug={project.slug}
          environmentId={place.environmentId}
        />
        <DialogActions>
          <Dialog.Close render={<Button variant="ghost" />}>
            {t("common:actions.close")}
          </Dialog.Close>
        </DialogActions>
      </DialogShell>
    </>
  );
}

/**
 * The one card of a page whose environment gives it nothing to read, in the middle of it, with the
 * way out. Every page of the console says it with this, so that one state has one look.
 */
export function OutageCard({
  outage,
  project,
  environment,
  place,
  onRetry,
  deploymentShown = false,
  onDashboard = false,
}: {
  outage: Outage;
  project: Project;
  environment: Environment;
  place: EnvironmentPlace;
  onRetry: () => unknown;
  /** The page shows the deploy of Dev under the card: no button to see it. */
  deploymentShown?: boolean;
  /** The card is on the dashboard, where Local is linked already. */
  onDashboard?: boolean;
}) {
  const { t } = useTranslation(["environments", "common"]);
  const { icon, tone, spin } = OUTAGE_LOOK[outage.kind];
  const name = environment.name;
  const deployment =
    environment.deployedByTool && !deploymentShown ? (
      <Deployment project={project} place={place} />
    ) : undefined;
  const canWrite = useCanWrite();
  // Where an address or a key is mended, for who may write; not Dev's, which are the tool's.
  const settings =
    environment.deployedByTool || !canWrite ? undefined : (
      <Link {...environmentSettingsLink(place)} className={buttonVariants({ variant: "outline" })}>
        {t("outage.settings")}
      </Link>
    );
  // The key of Local is not in its settings: the desktop application gives it, on the dashboard.
  const localKeyRefused =
    environment.readByBrowser && outage.kind === "unreadable" && outage.problem === "refused";
  const mend = !localKeyRefused ? (
    settings
  ) : onDashboard ? undefined : (
    <Link {...overviewLink(place)} className={buttonVariants({ variant: "outline" })}>
      {t("local.unlinked.action")}
    </Link>
  );
  // A retry where the state may change by itself: no answer, an error of the API, and Local,
  // mended on this machine.
  const retries =
    outage.kind === "offline" ||
    (outage.kind === "unreadable" && (outage.problem === "failed" || environment.readByBrowser));
  // Web apps alone are there and answer: what these pages lack is an API, not an application.
  // Read by the page already: the same query, not another one.
  const health = useEnvironmentHealth(place);
  const webOnly =
    outage.kind === "none" && health.data?.applications.some((one) => one.http !== null) === true;
  // Staging and Production are hosted by the developer, who connects them: said to who may, with
  // the guide that tells how.
  const hosted =
    !webOnly &&
    outage.kind === "none" &&
    canWrite &&
    !environment.deployedByTool &&
    !environment.readByBrowser &&
    project.applications.length > 0;
  const actions =
    outage.kind === "deploying" ? undefined : outage.kind === "none" ? (
      !canWrite ? undefined : project.applications.length === 0 ? (
        <Link {...projectEditorLink(place.project)} className={buttonVariants()}>
          {t("outage.openEditor")}
        </Link>
      ) : (
        <>
          <Link
            {...environmentSettingsLink(place)}
            className={buttonVariants({ variant: "outline" })}
          >
            {t("outage.settings")}
          </Link>
          {hosted && (
            <Link
              {...guideLink("environments", "staging-and-production")}
              className={buttonVariants({ variant: "outline" })}
            >
              {t("outage.guide")}
            </Link>
          )}
        </>
      )
    ) : retries || deployment !== undefined || mend !== undefined ? (
      <>
        {retries && <RetryButton primary onRetry={onRetry} />}
        {deployment ?? mend}
      </>
    ) : undefined;
  const cause = "problem" in outage ? causeOf(outage) : undefined;
  return (
    // A failure is said at once; a deploy under way or an empty environment is not one.
    <div role={outage.kind === "offline" || outage.kind === "unreadable" ? "alert" : "status"}>
      <StateBlock
        icon={icon}
        spin={spin}
        tone={tone}
        className="mx-auto my-12 max-w-lg"
        heading={
          <h2 className="text-lg font-semibold text-foreground">
            {webOnly
              ? t("outage.noApi.heading", { name })
              : t(`outage.${outage.kind}.heading`, { name })}
          </h2>
        }
        actions={actions}
      >
        <p>
          {outage.kind === "unreadable"
            ? outage.problem === "refused" && !environment.deployedByTool
              ? t("outage.unreadable.refused")
              : `${problemSaid(outage.problem, environment)}.`
            : outage.kind === "offline" && outage.problem === "blocked"
              ? // The tool refuses to connect there: not the application that is silent.
                `${problemSaid(outage.problem, environment)}.`
              : webOnly
                ? t("outage.noApi.body")
                : hosted
                  ? t("outage.none.hosted")
                  : t(`outage.${outage.kind}.body`)}
        </p>
        {cause !== undefined && <p className="font-mono text-xs wrap-anywhere">{cause}</p>}
      </StateBlock>
    </div>
  );
}
