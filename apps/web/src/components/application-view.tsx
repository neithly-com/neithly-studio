import { servesAdmin, servesFeature } from "@repo/schemas";
import { Link } from "@tanstack/react-router";
import { AppWindow, ExternalLink, Lock, Server, Settings } from "lucide-react";
import { useTranslation, Trans } from "react-i18next";

import {
  getReadApplicationDocumentationUrl,
  useListEnvironmentWorkflows,
  useReadApplicationRoutes,
  useReadEnvironmentPlan,
} from "#src/api/generated/api";
import type { Application, Environment, Project } from "#src/api/generated/api.schemas";
import { MonitoringTab } from "#src/components/app-monitoring";
import { ApplicationSettings } from "#src/components/application-settings";
import { CopyButton } from "#src/components/copy-button";
import { LoadError, Loading, StaleNotice } from "#src/components/load-state";
import { PageHeading } from "#src/components/page-heading";
import { usePlanFollowsDev } from "#src/components/plan-follows-dev";
import { type Route, routeOf, RoutesSection } from "#src/components/routes";
import { lookOf, StateDisc, useEnvironmentHealth } from "#src/components/sidebar-place";
import { STATUS_TEXT } from "#src/components/status";
import { Time } from "#src/components/time";
import { buttonVariants } from "#src/components/ui/button";
import { PageTabs } from "#src/components/ui/page-tabs";
import { sentenceLink, textLink } from "#src/components/ui/text-link";
import { DaysUnread, useWorkflowDays, WorkflowRows } from "#src/components/workflows-list";
import { WritersOnly } from "#src/components/writers-only";
import { i18n } from "#src/i18n/i18n";
import { filedBy } from "#src/lib/application-groups";
import { awaitsTheTool, useFrameworkOf } from "#src/lib/applications-read";
import {
  connectedDeployments,
  problemSaid,
  staleHealth,
  uncountedOf,
  unverified,
  upOf,
} from "#src/lib/environment";
import { formatCount, listOf } from "#src/lib/format";
import { type EnvironmentPlace, environmentSettingsLink, runsLink } from "#src/lib/links";
import { environmentQuery } from "#src/lib/polling";
import { useCanWrite } from "#src/lib/rights";
import {
  failuresOf,
  runsAndCalls,
  startedOf,
  useCalls,
  workflowFailuresLink,
} from "#src/lib/runs/calls";
import { currentVersionOf, httpTriggerOf, workflowGroups } from "#src/lib/runs/workflow-rows";
import { cn } from "#src/lib/utils";

/** « Sert la racine et orders · port 3000 »: what an API serves, as its description says. */
function servesText({
  serves,
  port,
}: {
  serves: { root: boolean; modules: string[] };
  port: number;
}) {
  const parts = [...(serves.root ? [i18n.t("application:root")] : []), ...serves.modules];
  return parts.length === 0
    ? i18n.t("application:servesNothing", { port: String(port) })
    : i18n.t("application:serves", { parts: listOf(parts), port: String(port) });
}

/** A figure of the application, and where it leads when it leads somewhere. */
function Figure({
  label,
  value,
  tone,
  hint,
  link,
}: {
  label: string;
  value: string;
  tone?: string | undefined;
  hint?: React.ReactNode;
  link?: ReturnType<typeof runsLink> | undefined;
}) {
  const shown = (
    <span className={cn("font-mono text-2xl font-semibold tabular-nums", tone)}>{value}</span>
  );
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-xl border bg-card px-4 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>
        {link ? (
          <Link {...link} className={cn("hit-area", textLink)}>
            {shown}
          </Link>
        ) : (
          shown
        )}
      </dd>
      <dd className="min-h-4 text-xs text-muted-foreground">{hint}</dd>
    </div>
  );
}

/** The parts of the page of an API. */
export const APPLICATION_TABS = [
  "overview",
  "workflows",
  "routes",
  "monitoring",
  "settings",
] as const;
export type ApplicationTab = (typeof APPLICATION_TABS)[number];

/**
 * An application in an environment: how it answers, at which address, what it serves; for an API
 * what its workflows did and its workflows; for a web app the status of its page. Not deployed
 * there, where to give its address.
 */
export function ApplicationView({
  project,
  environment,
  application,
  place,
  tab = "overview",
  trace,
  onTab,
}: {
  project: Project;
  environment: Environment;
  application: Application;
  place: EnvironmentPlace;
  /** The part of an API shown: its overview, its workflows, its routes, its monitoring (measures and log). */
  tab?: ApplicationTab;
  /** The request whose lines its log shows, by its trace: a link of a call gives it. */
  trace?: string | undefined;
  onTab: (tab: ApplicationTab) => void;
}) {
  const { t } = useTranslation(["application", "dashboard", "common", "workflows"]);
  const canWrite = useCanWrite();
  const health = useEnvironmentHealth(place);
  const plan = useReadEnvironmentPlan(place.projectId, place.environmentId, {
    query: { retry: false, staleTime: 60_000 },
  });
  usePlanFollowsDev(place, environment);
  const workflows = useListEnvironmentWorkflows(place.projectId, place.environmentId, {
    query: {
      ...environmentQuery,
      enabled: upOf(health) !== undefined && servesAdmin(application),
    },
  });
  const calls = useCalls(place, servesAdmin(application) ? upOf(health)?.revision : undefined);
  // Its workflows by the hour, as on the Workflows page; a site runs none.
  const days = useWorkflowDays(place, servesAdmin(application) ? health.data : undefined);
  const deployment = connectedDeployments(environment).find(
    (candidate) => candidate.applicationId === application.id,
  );
  const mine = health.data?.applications.find((item) => item.applicationId === application.id);
  const look = lookOf(deployment !== undefined, mine, health.isError);
  const framework = useFrameworkOf(project.id)(application.id);
  // An app that lists what it serves and leaves out workflows (an API of another language, ADR
  // 0032) has no tab for them; one that lists nothing is an API of the tool, which runs them.
  const runsWorkflows =
    mine?.features === undefined || servesFeature({ features: mine.features }, "workflows");
  const Icon = application.type === "web" ? AppWindow : Server;
  const described = plan.data?.applications.find(
    (item) => item.applicationId === application.id,
  )?.plan;
  const settings = { ...environmentSettingsLink(place), hash: application.slug };
  // Read once, for the count of its tab and for its tab.
  const routes = useReadApplicationRoutes(place.projectId, place.environmentId, application.id, {
    query: {
      enabled: deployment !== undefined && servesAdmin(application),
      retry: false,
      staleTime: 60_000,
    },
  });

  // That of Dev is a page of the tool, which reads the API for it: none while it does not answer.
  const documentation =
    deployment === undefined || !servesAdmin(application)
      ? undefined
      : !environment.deployedByTool
        ? `${deployment.url}/docs`
        : mine?.state === "unreachable"
          ? undefined
          : getReadApplicationDocumentationUrl(
              place.projectId,
              place.environmentId,
              application.id,
            );

  const head = (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <PageHeading>
          <span className="inline-flex items-center gap-2 align-top">
            <span aria-hidden className="relative flex shrink-0">
              <Icon className={cn("size-5", look.tone)} />
              <StateDisc disc={look.disc} />
            </span>
            {application.name}
          </span>
        </PageHeading>
        <span className="rounded border px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
          apps/{application.slug}
        </span>
        <span className="rounded border px-1.5 py-0.5 text-xs text-muted-foreground">
          {application.type === "web" ? "Web" : "API"}
          {framework !== undefined && ` · ${framework}`}
        </span>
        <span className={cn("text-sm", look.tone)}>{look.short}</span>
      </div>
      {deployment && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {environment.deployedByTool ? (
            // Its address is one of the server of the tool: from here, that of the visitor's own machine.
            <span className="inline-flex items-center gap-1.5">
              <Lock aria-hidden className="size-3.5" /> {t("fromTheToolOnly")}
            </span>
          ) : (
            <span className="inline-flex min-w-0 items-center gap-1">
              <code className="min-w-0 font-mono text-xs wrap-anywhere">{deployment.url}</code>
              <CopyButton
                value={deployment.url}
                label={t("copyAddress", { name: application.name })}
              />
            </span>
          )}
          {servesAdmin(application) && mine?.revision !== null && mine?.revision !== undefined && (
            <span>{t("revision", { revision: String(mine.revision) })}</span>
          )}
          {described && <span>{servesText(described)}</span>}
          {documentation !== undefined && (
            <a
              href={documentation}
              target="_blank"
              rel="noreferrer"
              className={cn("hit-area inline-flex items-center gap-1", sentenceLink)}
            >
              {t("documentation")} <ExternalLink aria-hidden className="size-3.5" />
              <span className="sr-only"> {t("newTab")}</span>
            </a>
          )}
        </div>
      )}
    </div>
  );

  // Where an application has no tabs (not deployed here, not read, not up, or a site), its
  // settings stay below what the page says: its name, group and removal are never out of reach.
  const ownSettings = (
    <div className="mt-6">
      <ApplicationSettings project={project} application={application} />
    </div>
  );

  if (!deployment) {
    const awaited = awaitsTheTool(environment, application);
    return (
      <>
        {head}
        <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed p-4">
          <p>{t("notDeployedIn", { name: application.name, environment: environment.name })}</p>
          {awaited === undefined ? (
            <WritersOnly>
              <Link {...settings} className={buttonVariants({ variant: "outline", size: "sm" })}>
                <Settings aria-hidden /> {t("dashboard:cards.addAddress")}
              </Link>
            </WritersOnly>
          ) : (
            <p className="text-sm text-muted-foreground">{awaited}</p>
          )}
        </div>
        {ownSettings}
      </>
    );
  }
  if (!health.data) {
    return (
      <>
        {head}
        {health.isError ? (
          <LoadError onRetry={health.refetch}>{unverified()}.</LoadError>
        ) : (
          <Loading>{t("checking")}</Loading>
        )}
        {/* Not while it is checked: its settings would show at the foot, then move to their
            tab when the check answers, and what was typed in them would be lost. */}
        {health.isError && ownSettings}
      </>
    );
  }
  // The data first: a check that fails after it keeps what it found, said stale.
  const stale = (
    <StaleNotice query={health} why={unverified()}>
      {staleHealth()}
    </StaleNotice>
  );
  if (mine && mine.state !== "up") {
    return (
      <>
        {head}
        {stale}
        <LoadError
          onRetry={health.refetch}
          detail={mine.message}
          actions={
            environment.deployedByTool || !canWrite ? undefined : (
              <Link {...settings} className={buttonVariants({ variant: "ghost" })}>
                {mine.state === "refused"
                  ? t("dashboard:cards.replaceKey", { name: application.name })
                  : t("dashboard:page.openSettings")}
              </Link>
            )
          }
        >
          {problemSaid(mine.state, environment)}
        </LoadError>
        {ownSettings}
      </>
    );
  }

  if (!servesAdmin(application)) {
    return (
      <>
        {head}
        {stale}
        <dl className="grid grid-cols-1 gap-3 @2xl/page:grid-cols-3">
          <Figure
            label={t("dashboard:cards.response")}
            value={mine?.http ? `HTTP ${mine.http.status}` : "—"}
          />
          <Figure
            label={t("dashboard:cards.checked")}
            value=""
            hint={<Time value={health.data.checkedAt} />}
          />
        </dl>
        {ownSettings}
      </>
    );
  }

  const figures = mine?.figures;
  const groups = workflowGroups({
    applications: project.applications,
    plan: plan.data,
    workflows: workflows.data,
    calls: calls.data,
    health: health.data,
  }).filter((group) => group.application?.id === application.id);
  // In the order the tables draw them: the root first, then each module.
  const rows = groups.flatMap((group) =>
    filedBy(group.rows, (row) => row.module).flatMap(({ items }) => items),
  );
  // A tile leads to the runs of a workflow only when the application has just one that runs apart.
  const durable = rows.filter((row) => !row.inRequest);
  const only = durable.length === 1 ? durable[0]!.slug : undefined;
  const failing = rows.filter((row) => failuresOf(row.recent) > 0);
  const recent = figures?.recent ?? null;
  const workflowOf = (route: Route) =>
    described?.workflows.find((workflow) => {
      const http = httpTriggerOf(currentVersionOf(workflow));
      return http !== undefined && routeOf([route], http.method, http.path) !== undefined;
    })?.slug;
  const overview = (
    <>
      {figures ? (
        <dl
          className={cn(
            "grid grid-cols-2 gap-3",
            recent?.calls ? "@2xl/page:grid-cols-5" : "@2xl/page:grid-cols-4",
          )}
        >
          <Figure
            label={t("dashboard:tiles.startedIn", { hours: figures.recent?.hours ?? 24 })}
            value={recent ? formatCount(startedOf(recent)) : "—"}
            hint={recent?.calls && runsAndCalls(recent.runs, recent.calls.total)}
            link={only ? runsLink(place, { workflow: only }) : undefined}
          />
          <Figure
            label={t("dashboard:tiles.failedIn", { hours: figures.recent?.hours ?? 24 })}
            value={recent ? formatCount(failuresOf(recent)) : "—"}
            tone={failuresOf(recent) > 0 ? STATUS_TEXT.failed : undefined}
            hint={
              <>
                {recent?.calls && runsAndCalls(recent.failed, recent.calls.failed)}
                {recent?.calls && figures.lastFailedAt && " · "}
                {figures.lastFailedAt && (
                  <Trans
                    t={t}
                    i18nKey="dashboard:health.last"
                    components={{ when: <Time value={figures.lastFailedAt} /> }}
                  />
                )}
              </>
            }
            link={
              recent?.failed === 0 && recent.calls
                ? recent.calls.failed > 0
                  ? runsLink(place, { tab: "calls" })
                  : undefined
                : only
                  ? runsLink(place, { workflow: only, status: "failed" })
                  : undefined
            }
          />
          {recent?.calls && (
            <Figure
              label={t("dashboard:tiles.refusedIn", { hours: recent.hours })}
              value={formatCount(recent.calls.refused)}
              tone={recent.calls.refused > 0 ? STATUS_TEXT.waiting : undefined}
              hint={t("dashboard:tiles.refusedHint")}
              link={recent.calls.refused > 0 ? runsLink(place, { tab: "calls" }) : undefined}
            />
          )}
          <Figure label={t("activeRuns")} value={formatCount(figures.active)} />
          <Figure
            label={t("late")}
            value={figures.overdue === null ? "—" : formatCount(figures.overdue)}
            tone={(figures.overdue ?? 0) > 0 ? "text-status-waiting" : undefined}
          />
        </dl>
      ) : (
        <p className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
          {mine ? uncountedOf(mine, health.data) : t("uncounted")}
        </p>
      )}
      {failing.length > 0 && (
        <section aria-labelledby="failing" className="flex flex-col gap-2">
          <h2 id="failing" className="text-base font-semibold">
            {t("dashboard:health.failures")}
          </h2>
          <ul className="flex flex-col gap-1 text-sm">
            {failing.map((row) => (
              <li key={row.slug}>
                <Link
                  {...workflowFailuresLink(place, row.slug, row.recent)}
                  className={cn("hit-area inline-flex flex-wrap items-baseline gap-x-2", textLink)}
                >
                  <span className="font-mono">{row.slug}</span>
                  <span className={STATUS_TEXT.failed}>
                    {t("failuresIn", { count: failuresOf(row.recent), hours: row.recent!.hours })}
                  </span>
                  {row.lastFailedAt && (
                    <span className="text-xs text-muted-foreground">
                      <Trans
                        t={t}
                        i18nKey="dashboard:health.last"
                        components={{ when: <Time value={row.lastFailedAt} /> }}
                      />
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
  const its = (
    <section aria-labelledby="its-workflows" className="flex flex-col gap-2">
      {/* The tab says it: the heading is for a screen reader, which lists them. */}
      <h2 id="its-workflows" className="sr-only">
        {t("common:nav.workflows")}
      </h2>
      {workflows.isError && !workflows.data ? (
        <LoadError onRetry={workflows.refetch}>{t("workflowsUnread")}</LoadError>
      ) : plan.isError && !plan.data ? (
        <LoadError onRetry={plan.refetch}>{t("descriptionsUnread")}</LoadError>
      ) : !workflows.data && health.isError ? (
        // Not read while the check fails: the check is what to try again.
        <LoadError onRetry={health.refetch}>{unverified()}.</LoadError>
      ) : !workflows.data || !plan.data ? (
        <Loading>{t("workflows:loading")}</Loading>
      ) : (
        <>
          <StaleNotice query={workflows}>{t("workflows:stale")}</StaleNotice>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {described ? t("noWorkflow") : t("undescribed")}
            </p>
          ) : (
            <>
              <DaysUnread days={days} />
              <WorkflowRows
                groups={groups}
                place={place}
                days={days}
                editor={{ project: project.slug, branch: environment.branch ?? undefined }}
              />
            </>
          )}
        </>
      )}
    </section>
  );
  return (
    <>
      {head}
      {stale}
      <PageTabs
        label={t("parts", { name: application.name })}
        value={tab === "workflows" && !runsWorkflows ? "overview" : tab}
        onChange={onTab}
        tabs={[
          { value: "overview", label: t("tabs.overview"), content: overview },
          ...(runsWorkflows
            ? [
                {
                  value: "workflows" as const,
                  label: t("common:nav.workflows"),
                  count: workflows.data && plan.data ? rows.length : undefined,
                  content: its,
                },
              ]
            : []),
          {
            value: "routes",
            label: t("tabs.routes"),
            // Those of the project: the system's are the same in every API.
            count: routes.data?.routes.filter((route) => !route.system).length,
            content: (
              <RoutesSection
                routes={routes}
                base={environment.deployedByTool ? undefined : deployment.url}
                place={place}
                branch={environment.branch}
                workflowOf={workflowOf}
              />
            ),
          },
          {
            value: "monitoring",
            label: t("tabs.monitoring"),
            content: (
              <MonitoringTab
                place={place}
                name={application.name}
                applicationId={application.id}
                revision={mine?.revision ?? null}
                features={mine?.features}
                trace={trace}
              />
            ),
          },
          {
            value: "settings",
            label: t("tabs.settings"),
            content: <ApplicationSettings project={project} application={application} />,
          },
        ]}
      />
    </>
  );
}
