import { Link } from "@tanstack/react-router";
import { Trans, useTranslation } from "react-i18next";

import type {
  Application,
  Environment,
  EnvironmentHealth,
  Repository,
} from "#src/api/generated/api.schemas";
import type { Project } from "#src/api/generated/api.schemas";
import { OutageIcon, useDeploying, useFailedDeploy } from "#src/components/environment-outage";
import { type ApplicationLook, lookOf, StateDisc } from "#src/components/sidebar-place";
import { Time } from "#src/components/time";
import { CutText } from "#src/components/ui/cut-text";
import { sentenceLink, textLink } from "#src/components/ui/text-link";
import { Tooltip } from "#src/components/ui/tooltip";
import { i18n } from "#src/i18n/i18n";
import { FAMILY_ICONS } from "#src/lib/application-family";
import { awaitsTheTool } from "#src/lib/applications-read";
import { commitLink } from "#src/lib/commit-link";
import { outageKindOf, outageOf, outageWord, problemSaid } from "#src/lib/environment";
import { applicationLink, environmentSettingsLink, placeOf } from "#src/lib/links";
import { useCanWrite } from "#src/lib/rights";
import { failuresOf } from "#src/lib/runs/calls";
import { cn } from "#src/lib/utils";

export type Health = { data: EnvironmentHealth | undefined; failed: boolean };

/** What an environment whose health is not read yet has. */
export const NO_HEALTH: Health = { data: undefined, failed: false };

const deploymentOf = (environment: Environment, applicationId: string) =>
  environment.deployments.find((deployment) => deployment.applicationId === applicationId);

/** Whether a look is that of an application that answers. */
export const isUp = (look: ApplicationLook) =>
  look.tone === "text-status-completed" && look.disc === null;

/** The look of an environment that answers with the code before a failed deploy. */
export const deployFailedLook = (up: ApplicationLook): ApplicationLook => ({
  ...up,
  tone: "text-status-waiting",
  disc: "warn",
  words: i18n.t("projects:matrix.deployFailed"),
  short: i18n.t("projects:matrix.deployFailed"),
});

/** The commit an API runs, as git abbreviates it, linked to its page at the host when known. */
function CommitOf({
  commit,
  remote,
  dates,
}: {
  commit: string;
  remote: Repository["remote"] | undefined;
  dates: Record<string, string> | undefined;
}) {
  const { t } = useTranslation("projects");
  const link = remote ? commitLink(remote.url, remote.host?.kind, commit) : undefined;
  const short = commit.slice(0, 7);
  const at = Object.entries(dates ?? {}).find(([full]) => full.startsWith(commit))?.[1];
  const sha =
    link === undefined ? (
      <Tooltip content={commit}>
        <code className="font-mono">{short}</code>
      </Tooltip>
    ) : (
      <Tooltip content={commit}>
        <a href={link} target="_blank" rel="noreferrer" className={cn("font-mono", textLink)}>
          {short}
        </a>
      </Tooltip>
    );
  if (at !== undefined) {
    // The date of the commit it runs: when what it runs was last changed, on the same line.
    return (
      <span className="text-xs text-muted-foreground">
        <Trans t={t} i18nKey="matrix.commitAt" components={{ sha, date: <Time value={at} /> }} />
      </span>
    );
  }
  return (
    <span className="text-xs text-muted-foreground">
      {t("matrix.commit")} {sha}
    </span>
  );
}

export function EnvironmentCell({
  project,
  environment,
  application,
  health,
  remote,
  dates,
}: {
  project: Project;
  environment: Environment;
  application: Application;
  health: Health;
  /** Where the commit it runs is shown, at the host of the remote. */
  remote: Repository["remote"] | undefined;
  /** When the commits were made, by full sha. */
  dates: Record<string, string> | undefined;
}) {
  const { t } = useTranslation(["projects", "common", "environments"]);
  const canWrite = useCanWrite();
  const place = placeOf(project, environment);
  const deployment = deploymentOf(environment, application.id);
  const mine = health.failed
    ? undefined
    : health.data?.applications.find((item) => item.applicationId === application.id);
  const deploying = useDeploying(
    project.id,
    environment,
    deployment !== undefined && outageOf(health.data, false) !== undefined,
  );
  const failedDeploy = useFailedDeploy(project.id, environment);
  if (!deployment) {
    const awaited = awaitsTheTool(environment, application);
    return (
      <div className="flex flex-col gap-1 rounded-md border border-dashed p-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <OutageIcon kind="none" className="size-4 shrink-0" />
          {outageWord("none")}
        </span>
        <span>{t("environments:stateDetail.none")}</span>
        {awaited === undefined ? (
          canWrite && (
            <Link
              {...environmentSettingsLink(place)}
              hash={application.slug}
              className={cn("hit-area self-start", sentenceLink)}
              aria-label={t("matrix.addAddressOf", {
                application: application.name,
                environment: environment.name,
              })}
            >
              {/* Its visible words first in its name, as a voice control reads it. */}
              {t("matrix.addAddress")}
            </Link>
          )
        ) : (
          <span>{awaited}</span>
        )}
      </div>
    );
  }
  if (!deployment.connected) {
    // Deployed where the tool does not reach it (ADR 0033): its address, and no state to read.
    return (
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground">{t("matrix.notConnected")}</span>
        <code className="font-mono text-xs wrap-anywhere text-muted-foreground">
          {deployment.url}
        </code>
      </div>
    );
  }
  const state = mine;
  const base = lookOf(true, state, health.failed, deploying);
  const stale = failedDeploy?.runs != null && !deploying && isUp(base) ? failedDeploy : undefined;
  const look = stale ? deployFailedLook(base) : base;
  const Icon = FAMILY_ICONS[application.type];
  const figures = state?.figures;
  return (
    <div className="flex flex-col gap-1">
      <CutText title={state?.message} className="flex items-center gap-2">
        <span aria-hidden className="relative flex shrink-0">
          <Icon className={cn("size-4", look.tone)} />
          <StateDisc disc={look.disc} />
        </span>
        <Link
          {...applicationLink(place, application.slug)}
          className={cn("hit-area font-medium underline-offset-4 hover:underline", look.tone)}
        >
          {/* Its visible word first in its name, as a voice control reads it. */}
          {look.short}{" "}
          <span className="sr-only">
            {t("matrix.where", { application: application.name, environment: environment.name })}
          </span>
        </Link>
      </CutText>
      {/* That of Dev is one of the server of the tool, which nothing else reaches (ADR 0020). */}
      {!environment.deployedByTool && (
        <code className="font-mono text-xs wrap-anywhere text-muted-foreground">
          {deployment.url}
        </code>
      )}
      {state?.commit != null && !stale && (
        <CommitOf commit={state.commit} remote={remote} dates={dates} />
      )}
      {/* A line kept for what it did, from the start: the cell keeps its height as it comes. */}
      <span className="min-h-4 text-xs text-muted-foreground">
        {stale ? (
          <Trans
            t={t}
            i18nKey="matrix.deployFailedDetail"
            values={{
              runs: (stale.runs ?? "").slice(0, 7),
              failed: (stale.failed ?? "").slice(0, 7),
            }}
            components={{ date: stale.endedAt ? <Time value={stale.endedAt} /> : <span /> }}
          />
        ) : state?.state === "refused" && !environment.deployedByTool && !deploying ? (
          <>
            <span className="block">{t("environments:stateDetail.refused")}</span>
            {canWrite && (
              <Link
                {...environmentSettingsLink(place)}
                hash={application.slug}
                className={cn("hit-area", sentenceLink)}
              >
                <Trans
                  t={t}
                  i18nKey="matrix.replaceKey"
                  values={{ application: application.name, environment: environment.name }}
                  components={{ span: <span className="sr-only" /> }}
                />
              </Link>
            )}
          </>
        ) : state?.state === "up" ? (
          application.type === "web" ? (
            state.http && `HTTP ${state.http.status}`
          ) : figures?.recent ? (
            failuresOf(figures.recent) === 0 ? (
              t("matrix.noFailure", { hours: figures.recent.hours })
            ) : (
              <>
                {t("matrix.failures", {
                  count: failuresOf(figures.recent),
                  hours: figures.recent.hours,
                })}
                {figures.lastFailedAt && (
                  <Trans
                    t={t}
                    i18nKey="matrix.lastFailure"
                    components={{ date: <Time value={figures.lastFailedAt} /> }}
                  />
                )}
              </>
            )
          ) : null
        ) : deploying ? (
          t("environments:stateDetail.deploying")
        ) : state?.state === "refused" ? (
          environment.deployedByTool ? (
            problemSaid(state.state, environment)
          ) : null
        ) : state && outageKindOf(state.state) === "offline" ? (
          t("environments:stateDetail.offline")
        ) : state ? (
          problemSaid(state.state, environment)
        ) : null}
      </span>
    </div>
  );
}
