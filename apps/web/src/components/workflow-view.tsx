import { type IndexedWorkflow, type OutlineNode, readFile } from "@repo/element-index";
import { Link, useNavigate } from "@tanstack/react-router";
import { Ban, CodeXml, FlaskConical, Hourglass, Workflow } from "lucide-react";
import { Fragment, type ReactNode, useId, useMemo, useState } from "react";
import { useTranslation, Trans } from "react-i18next";

import {
  useGetRepository,
  useListEnvironmentWorkflows,
  useReadApplicationRoutes,
  useReadElementIndex,
  useReadEnvironmentPlan,
  useReadRepositoryFile,
  useReadVersionHistory,
} from "#src/api/generated/api";
import type {
  Environment,
  EnvironmentPlan,
  Project,
  VersionHistory,
} from "#src/api/generated/api.schemas";
import { CallProblems } from "#src/components/calls/call-problems";
import { useBucketLabels } from "#src/components/charts/buckets";
import { MiniBars } from "#src/components/charts/mini-bars";
import { CodeTokens } from "#src/components/code-text";
import { KnownNodes, useNodesOf } from "#src/components/extension-nodes/known-nodes";
import { type FluxRow, fluxGraph } from "#src/components/flux/graph";
import { LoadError, Loading, PageState, StaleNotice } from "#src/components/load-state";
import { Markdown } from "#src/components/markdown";
import { Organigram } from "#src/components/organigram/organigram";
import { Pile } from "#src/components/organigram/pile";
import { REQUESTS_REVISION } from "#src/components/overview/run-charts";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { PageHeading } from "#src/components/page-heading";
import { usePlanFollowsDev } from "#src/components/plan-follows-dev";
import { RouteDoc, routeOf } from "#src/components/routes";
import { RestoreVersion } from "#src/components/run/restore-version";
import {
  ActionsUnavailable,
  useOperatorActions,
  WorkflowSwitch,
} from "#src/components/run/run-actions";
import { useEnvironmentHealth } from "#src/components/sidebar-place";
import { STATUS_TEXT, TONE_SURFACE } from "#src/components/status";
import { Time } from "#src/components/time";
import { buttonVariants } from "#src/components/ui/button";
import { CutText } from "#src/components/ui/cut-text";
import { Fact } from "#src/components/ui/fact";
import { InlineCode } from "#src/components/ui/inline-code";
import { type PageTab, PageTabs } from "#src/components/ui/page-tabs";
import { Segmented } from "#src/components/ui/segmented";
import { Shown } from "#src/components/ui/shown";
import { Switch } from "#src/components/ui/switch";
import { sentenceLink, textLink } from "#src/components/ui/text-link";
import { Tooltip } from "#src/components/ui/tooltip";
import { i18n } from "#src/i18n/i18n";
import { languageOf } from "#src/lib/editor/files";
import {
  connectedDeployments,
  lastUpOf,
  staleHealth,
  unverified,
  upOf,
} from "#src/lib/environment";
import { formatCount, listOfNodes } from "#src/lib/format";
import {
  applicationLink,
  type EnvironmentPlace,
  projectEditorLink,
  runsLink,
  workflowLink,
  workflowsLink,
} from "#src/lib/links";
import { environmentQuery } from "#src/lib/polling";
import { useCanWrite } from "#src/lib/rights";
import { CALLS_REVISION, recentOf, useCalls } from "#src/lib/runs/calls";
import { useRunsOfTheDay } from "#src/lib/runs/day-stats";
import { useHiddenStats, useToggleHiddenStats } from "#src/lib/runs/hidden-stats";
import { problemOf } from "#src/lib/runs/runs";
import { testable } from "#src/lib/runs/test-mode";
import {
  currentReadTriggerOf,
  currentVersionOf,
  type DescribedWorkflow,
  httpTriggerOf,
  type ReadWorkflow,
  triggerText,
} from "#src/lib/runs/workflow-rows";
import { usePhone } from "#src/lib/ui/media";
import { saidText } from "#src/lib/ui/said";
import { cn } from "#src/lib/utils";

/** The runs a workflow keeps that are not finished. */
export const ACTIVE = ["pending", "running", "sleeping", "waiting", "paused", "blocked"] as const;

/** The revision of the admin API that knows the status `blocked`. */
export const BLOCKED_REVISION = 13;

/**
 * The runs not finished, as a filter of the list of runs: a project before revision 13 refuses
 * `blocked`, which it never gives anyway.
 */
export const activeFilter = (revision: number) =>
  revision >= BLOCKED_REVISION ? ACTIVE : ACTIVE.filter((status) => status !== "blocked");

/** Who hears an event, after its name: « , qui lance a et débloque b ». */
function Heard({
  event,
  place,
}: {
  event: { listeners: FluxRow[]; waiters: FluxRow[] };
  place: EnvironmentPlace;
}) {
  const { t } = useTranslation("workflow");
  const starts = event.listeners.length > 0;
  const unblocks = event.waiters.length > 0;
  if (!starts && !unblocks) {
    return <span className="text-muted-foreground">{t("heardBy.nothing")}</span>;
  }
  return (
    <Trans
      t={t}
      i18nKey={
        starts && unblocks ? "heardBy.both" : starts ? "heardBy.started" : "heardBy.unblocked"
      }
      components={{
        started: rowsOf(event.listeners, place),
        unblocked: rowsOf(event.waiters, place),
      }}
    />
  );
}

/** The parts of the page of a workflow. */
export const WORKFLOW_TABS = ["overview", "runs", "documentation", "versions", "options"] as const;
export type WorkflowTab = (typeof WORKFLOW_TABS)[number];

/** The check of the environment, as the page reads it. */
type HealthCheck = ReturnType<typeof useEnvironmentHealth>;

/** The read of the descriptions of the APIs of the environment, as the page holds it. */
interface PlanRead {
  data: EnvironmentPlan | undefined;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
}

/** A workflow and its application, linked: « Expédier la commande (Expéditions) ». */
function RowLink({ row, place }: { row: FluxRow; place: EnvironmentPlace }) {
  return (
    <span>
      <Link {...workflowLink(place, row.slug)} className={cn("hit-area", textLink)}>
        {row.name}
      </Link>{" "}
      <span className="text-muted-foreground">({row.application.name})</span>
    </span>
  );
}

/** Rows in a sentence: « a, b et c ». */
function rowsOf(rows: FluxRow[], place: EnvironmentPlace) {
  return (
    <Shown
      what={listOfNodes(rows).map((part, index) =>
        typeof part === "string" ? (
          <Fragment key={index}>{part}</Fragment>
        ) : (
          <RowLink key={part.key} row={part} place={place} />
        ),
      )}
    />
  );
}

/** A figure of the activity of a workflow, under its name, in a tile. */
function Kpi({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border bg-card px-3 py-2">
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd className="min-w-0 text-base [&_time]:whitespace-normal">{children}</dd>
    </div>
  );
}

/**
 * What a workflow run in the request did in the last 24 hours (#540): it leaves no run, but from
 * revision 22 its app counts its calls by the hour (ADR 0048), so its page draws them as the list
 * of the workflows does, with how many failed. A project before that revision says which one it
 * needs: nothing else can count its calls.
 */
function RequestActivity({
  slug,
  place,
  health,
  environment,
}: {
  slug: string;
  place: EnvironmentPlace;
  health: HealthCheck;
  environment: Environment;
}) {
  const { t } = useTranslation(["workflow", "workflows", "common", "dashboard"]);
  const up = lastUpOf(health.data);
  const counted = up !== undefined && up.revision >= REQUESTS_REVISION;
  const { day } = useRunsOfTheDay(place, counted);
  const calls = useCalls(place, up?.revision);
  const labels = useBucketLabels(day.data);
  let body: ReactNode;
  if (!up) {
    body = <Unreachable health={health} environment={environment} />;
  } else if (!counted) {
    body = (
      <p className="text-sm text-muted-foreground">
        {t("activity.callsNotCounted", { revision: up.revision, needed: REQUESTS_REVISION })}
      </p>
    );
  } else if (!day.data) {
    body = day.isError ? (
      <LoadError onRetry={day.refetch}>{t("activity.unread")}</LoadError>
    ) : (
      <Loading>{t("activity.callsLoading")}</Loading>
    );
  } else {
    const series = day.data.workflows.find((workflow) => workflow.slug === slug);
    const zeros = labels.map(() => 0);
    const completed = series?.completed ?? zeros;
    const failed = series?.failed ?? zeros;
    const ended = completed.reduce((sum, n) => sum + n, 0);
    const refused = series?.refused;
    const turned = refused?.reduce((sum, n) => sum + n, 0) ?? 0;
    const lost = failed.reduce((sum, n) => sum + n, 0);
    // The figures every other screen gives once the app counts its calls apart; the bars start on
    // the hour, so their sum may hold a few more.
    const recent = recentOf(slug, null, calls.data, true)?.calls;
    body = (
      <>
        <StaleNotice query={day}>{t("activity.stale")}</StaleNotice>
        <dl
          className={cn(
            "grid grid-cols-2 gap-3 text-sm",
            recent ? "sm:max-w-2xl sm:grid-cols-3" : "sm:max-w-md",
          )}
        >
          <Kpi term={t("activity.calledIn", { hours: 24 })}>
            <span className="font-mono">{formatCount(recent?.total ?? ended + turned + lost)}</span>
          </Kpi>
          <Kpi term={t("dashboard:tiles.failedIn", { hours: 24 })}>
            <span className={cn("font-mono", (recent?.failed ?? lost) > 0 && STATUS_TEXT.failed)}>
              {formatCount(recent?.failed ?? lost)}
            </span>
          </Kpi>
          {recent && (
            <Kpi term={t("dashboard:tiles.refusedIn", { hours: 24 })}>
              <span className={cn("font-mono", recent.refused > 0 && STATUS_TEXT.waiting)}>
                {formatCount(recent.refused)}
              </span>
            </Kpi>
          )}
        </dl>
        <div className="rounded-lg border bg-card px-3 py-2">
          <MiniBars
            completed={completed}
            refused={refused}
            failed={failed}
            buckets={labels}
            label={t(refused ? "activity.callsByHourWithRefusals" : "activity.callsByHour", {
              workflow: slug,
              refused: t("common:runCounts.refused", { count: turned }),
              completed: t("activity.endedCalls", { count: ended }),
              failed: t("common:runCounts.failed", { count: lost }),
            })}
            className="h-16"
          />
          <div className="flex justify-between font-mono text-xs text-muted-foreground">
            <span>{labels[0]}</span>
            <span>{labels.at(-1)}</span>
          </div>
        </div>
      </>
    );
  }
  return (
    <section aria-labelledby="activity" className="flex flex-col gap-2">
      <h2 id="activity" className="text-base font-semibold">
        {t("activity.title")}
      </h2>
      {body}
    </section>
  );
}

/**
 * Why the runs of the workflow do not read: the check of the environment failed, or found that no
 * API answers there. Its activity and its last runs say it the same way.
 */
function Unreachable({ health, environment }: { health: HealthCheck; environment: Environment }) {
  const { t } = useTranslation(["workflow", "common"]);
  if (!health.data) {
    return health.isError ? (
      <LoadError onRetry={health.refetch}>{unverified()}.</LoadError>
    ) : (
      <Loading>{t("common:checkingEnvironment")}</Loading>
    );
  }
  return (
    <p className="text-sm text-muted-foreground">
      {t("noAnswer.runs", { environment: environment.name })}
    </p>
  );
}

/**
 * A workflow of an environment: what it does, as its description and the others' say it (what
 * starts it, what it emits and who hears it, what it waits for), what it did lately, its versions,
 * its last runs. Its written documentation comes with the definition of the project. Not found
 * only once the check, the descriptions and the workflows of the database were read; the data
 * first: a read that fails after them keeps the page, said stale.
 */
export function WorkflowView({
  project,
  environment,
  slug,
  place,
  tab = "overview",
  onTab,
}: {
  project: Project;
  environment: Environment;
  slug: string;
  place: EnvironmentPlace;
  /** The part shown: its overview, its documentation, its last runs or its versions. */
  tab?: WorkflowTab;
  onTab: (tab: WorkflowTab) => void;
}) {
  const { t } = useTranslation(["workflow", "application", "common", "dashboard"]);
  const health = useEnvironmentHealth(place);
  const plan = useReadEnvironmentPlan(place.projectId, place.environmentId, {
    query: { retry: false, staleTime: 60_000 },
  });
  usePlanFollowsDev(place, environment);
  const workflows = useListEnvironmentWorkflows(place.projectId, place.environmentId, {
    query: { ...environmentQuery, enabled: upOf(health) !== undefined },
  });
  // What the page draws: the last check that answered, kept when the next one fails.
  const up = lastUpOf(health.data);
  const calls = useCalls(place, up?.revision);
  const graph = fluxGraph({
    applications: project.applications,
    environment,
    plan: plan.data,
    workflows: workflows.data,
    health: health.data,
  });
  const row = [...graph.rows.values()].find((candidate) => candidate.slug === slug);
  const read = workflows.data?.workflows.find((candidate) => candidate.slug === slug);
  const described = describedOf(plan.data, slug);
  const durable = row ? !row.inRequest : read !== undefined;
  const operator = useOperatorActions({ ids: place, project, environment });
  const canWrite = useCanWrite();
  const history = useVersionHistory(project, environment, slug, durable);
  const title = <PageTitle parts={[slug, environment.name, project.name]} />;
  const stale = (
    <StaleNotice query={health} why={unverified()}>
      {staleHealth()}
    </StaleNotice>
  );

  if (!row && !read) {
    // Said not there only once the check, the descriptions and the workflows of the database were
    // read; else what could not be read, under its slug.
    const unknown =
      !plan.isPending &&
      !(plan.isError && !plan.data) &&
      health.data?.environment.state === "up" &&
      workflows.data !== undefined;
    if (unknown) {
      return (
        <>
          <PageTitle parts={[t("common:missing.workflow"), environment.name, project.name]} />
          <PageState
            icon={Workflow}
            heading={<PageHeading>{t("common:missing.workflow")}</PageHeading>}
            actions={
              <Link {...workflowsLink(place)} className={buttonVariants()}>
                {t("seeAll")}
              </Link>
            }
          >
            <p>{t("unknown", { environment: environment.name, workflow: slug })}</p>
            {stale}
          </PageState>
        </>
      );
    }
    return (
      <>
        {title}
        <PageBody className="gap-6">
          <PageHeading className="font-mono">{slug}</PageHeading>
          {stale}
          <NotFound health={health} plan={plan} workflows={workflows} environment={environment} />
        </PageBody>
      </>
    );
  }

  const name = row?.name ?? read?.name ?? slug;
  const listened = row?.listens
    ? graph.events.find((event) => event.name === row.listens)
    : undefined;
  const late = up?.overdue?.workflows?.find((item) => item.slug === slug);
  const active = read
    ? ACTIVE.reduce((sum, status) => sum + (read.runs[status] ?? 0), 0)
    : undefined;
  const numbers = versionsOf(described, read, history.data);
  const current = read?.currentVersion ?? described?.version;
  const started = history.data?.versions.find((version) => version.version === current);

  const tabs: PageTab<WorkflowTab>[] = [
    {
      value: "overview",
      label: t("application:tabs.overview"),
      content: (
        <>
          <section aria-labelledby="what-it-does" className="flex flex-col gap-2">
            <h2 id="what-it-does" className="text-base font-semibold">
              {t("does.title")}
            </h2>
            {plan.isError && !plan.data && (
              <LoadError onRetry={plan.refetch}>{t("does.unread")}</LoadError>
            )}
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              <Fact term={t("does.startedBy")}>
                {row?.trigger ?? triggerText(currentReadTriggerOf(read))}
                {listened && listened.emitters.length > 0 && (
                  <Trans
                    t={t}
                    i18nKey="emittedBy"
                    components={{ rows: rowsOf(listened.emitters, place) }}
                  />
                )}
              </Fact>
              {row && row.emits.length > 0 && (
                <Fact term={t("does.emits")}>
                  <ul className="flex flex-col gap-1">
                    {row.emits.map((emitted) => {
                      const event = graph.events.find((candidate) => candidate.name === emitted);
                      return (
                        <li key={emitted}>
                          <span className="font-mono">{emitted}</span>
                          {event && <Heard event={event} place={place} />}
                        </li>
                      );
                    })}
                  </ul>
                </Fact>
              )}
              {row && row.waits.length > 0 && (
                <Fact term={t("does.waitsFor")}>
                  <ul className="flex flex-col gap-1">
                    {row.waits.map((awaited) => {
                      const event = graph.events.find((candidate) => candidate.name === awaited);
                      return (
                        <li key={awaited}>
                          <span className="font-mono">{awaited}</span>
                          {event && event.emitters.length > 0 ? (
                            <Trans
                              t={t}
                              i18nKey="emittedBy"
                              components={{ rows: rowsOf(event.emitters, place) }}
                            />
                          ) : (
                            <span className="text-muted-foreground">{t("does.nobodyEmits")}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </Fact>
              )}
            </dl>
            <WorkflowSteps project={project} environment={environment} slug={slug} />
          </section>
          {!durable && (
            <RequestActivity slug={slug} place={place} health={health} environment={environment} />
          )}
          {durable && (
            <section aria-labelledby="activity" className="flex flex-col gap-2">
              <h2 id="activity" className="text-base font-semibold">
                {t("activity.title")}
              </h2>
              {!up ? (
                <Unreachable health={health} environment={environment} />
              ) : !workflows.data ? (
                workflows.isError ? (
                  <LoadError onRetry={workflows.refetch}>{t("activity.unread")}</LoadError>
                ) : health.isError ? (
                  // Not read while the check fails: the check is what to try again.
                  <LoadError onRetry={health.refetch}>{unverified()}.</LoadError>
                ) : (
                  <Loading>{t("runs.loading")}</Loading>
                )
              ) : !read ? (
                <p className="text-sm text-muted-foreground">
                  {t("activity.unknown", { environment: environment.name })}
                </p>
              ) : (
                <>
                  <StaleNotice query={workflows}>{t("activity.stale")}</StaleNotice>
                  {/* Five figures side by side: how many started and failed lately, how many
                      are unfinished, and when it last ran and last failed. */}
                  <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 xl:grid-cols-5">
                    <Kpi term={t("dashboard:tiles.startedIn", { hours: read.recent?.hours ?? 0 })}>
                      <span className="font-mono">{formatCount(read.recent?.runs ?? 0)}</span>
                    </Kpi>
                    <Kpi term={t("dashboard:tiles.failedIn", { hours: read.recent?.hours ?? 0 })}>
                      {read.recent && read.recent.failed > 0 ? (
                        <Link
                          {...runsLink(place, { workflow: slug, status: "failed" })}
                          className={cn("hit-area font-mono underline", STATUS_TEXT.failed)}
                        >
                          {formatCount(read.recent.failed)}
                        </Link>
                      ) : (
                        <span className="font-mono">0</span>
                      )}
                    </Kpi>
                    <Kpi term={t("activity.unfinished")}>
                      <span className="font-mono">{formatCount(active ?? 0)}</span>
                    </Kpi>
                    <Kpi term={t("activity.lastRun")}>
                      <Time value={read.lastRunAt ?? null} />
                    </Kpi>
                    <Kpi term={t("activity.lastFailure")}>
                      <Time value={read.lastFailedAt ?? null} />
                    </Kpi>
                  </dl>
                  {late && (
                    <p className="text-sm text-status-waiting">
                      {t("application:late")}:{" "}
                      <Trans
                        t={t}
                        i18nKey="activity.lateRuns"
                        count={late.runs}
                        components={{ when: <Time value={late.oldest} /> }}
                      />
                    </p>
                  )}
                  <p className="text-sm">
                    <Link
                      {...runsLink(place, { workflow: slug })}
                      className={cn("hit-area", sentenceLink)}
                    >
                      {t("runs.all")}
                    </Link>
                  </p>
                </>
              )}
            </section>
          )}
        </>
      ),
    },
  ];
  // One that runs in the request leaves no run: its tab says why its last calls went wrong, once
  // the app keeps it.
  if (!durable && up !== undefined && up.revision >= CALLS_REVISION) {
    const route = described && httpTriggerOf(currentVersionOf(described));
    tabs.push({
      value: "runs",
      label: t("common:nav.runs"),
      content: (
        <CallProblems
          place={place}
          slug={slug}
          name={name}
          route={route && `${route.method} ${route.path}`}
          recent={recentOf(slug, null, calls.data, true)}
          application={row?.application.slug}
        />
      ),
    });
  }
  // Only a workflow that has some: a written description, or a route to call.
  const documented =
    described?.description || httpTriggerOf(described && currentVersionOf(described));
  // A description that could not be read is said in its tab, with the way to read it again.
  if (plan.data ? documented : plan.isError) {
    tabs.push({
      value: "documentation",
      label: t("documentation.title"),
      content: (
        <WorkflowDocumentation
          plan={plan}
          described={described}
          row={row}
          environment={environment}
          place={place}
        />
      ),
    });
  }
  tabs.push({
    value: "versions",
    label: t("versions.title"),
    count: numbers.length,
    content: (
      <section aria-labelledby="versions" className="flex flex-col gap-2">
        <h2 id="versions" className="sr-only">
          {t("versions.title")}
        </h2>
        {(read?.versions ?? [])
          .filter((version) => version.status === "retired" && (version.unfinished ?? 0) > 0)
          .map((version) => (
            <div
              key={version.version}
              className={cn(
                "flex flex-col items-start gap-2 rounded-lg px-3 py-2 text-sm",
                TONE_SURFACE.danger,
              )}
            >
              <p>
                {t("versions.codeGone", {
                  count: version.unfinished!,
                  version: String(version.version),
                  environment: environment.name,
                })}
              </p>
              <RestoreVersion
                project={project}
                environment={environment}
                workflow={slug}
                version={version.version}
                runs={version.unfinished!}
              />
            </div>
          ))}
        <Versions numbers={numbers} described={described} read={read} history={history.data} />
      </section>
    ),
  });
  tabs.push({
    value: "options",
    label: t("options.title"),
    content: <StatisticsSetting projectId={project.id} slug={slug} />,
  });
  // A tab it has not: its overview.
  const shown = tabs.some((item) => item.value === tab) ? tab : "overview";

  return (
    <PageBody className="gap-6">
      {title}
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
          {name === slug ? (
            <PageHeading className="font-mono">{slug}</PageHeading>
          ) : (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <PageHeading className="min-w-0 wrap-anywhere">{name}</PageHeading>
              <code className="rounded border px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                {slug}
              </code>
            </div>
          )}
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {durable && current !== undefined && (
              // The commit that created the version (ADR 0022): its id, unique where the number
              // is not, once the history of its branch is read.
              <CutText className="font-mono" title={t("currentVersion")}>
                v{current}
                {started && (
                  <>
                    {" · "}
                    <Tooltip content={started.commit}>
                      <abbr className="no-underline">{started.commit.slice(0, 7)}</abbr>
                    </Tooltip>
                  </>
                )}
              </CutText>
            )}
            {row && (
              <Link
                {...applicationLink(place, row.application.slug)}
                className={cn("hit-area", textLink)}
              >
                {row.application.name}
              </Link>
            )}
            {described?.module && (
              <span className="font-mono text-xs text-muted-foreground">
                {t("module", { module: described.module })}
              </span>
            )}
            <span className="text-muted-foreground">{durable ? t("durable") : t("inRequest")}</span>
            {(row?.disabled || read?.enabled === false) && (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Ban aria-hidden className="size-3.5" /> {t("disabled")}
              </span>
            )}
            {late && (
              <span className="inline-flex items-center gap-1 text-status-waiting">
                <Hourglass aria-hidden className="size-3.5" /> {t("application:late")}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* What the page of a workflow is for, most often: its code (lot 4 of the big test). */}
          <Link
            {...projectEditorLink(project.slug, {
              branch: environment.branch ?? undefined,
              workflow: slug,
            })}
            className={cn(buttonVariants(), "hit-area")}
          >
            <CodeXml aria-hidden data-icon="inline-start" />
            {t("common:actions.openInEditor")}
          </Link>
          {/* Where the environment has a test mode, Local or Dev: tried from its page, with no
              guess that « Tester » is in the editor (test of 2026-12-13, J19). */}
          {testable(environment) && canWrite && (
            <Link
              {...projectEditorLink(project.slug, {
                branch: environment.branch ?? undefined,
                workflow: slug,
                test: true,
              })}
              className={cn(buttonVariants({ variant: "outline" }), "hit-area")}
            >
              <FlaskConical aria-hidden data-icon="inline-start" />
              {t("test")}
            </Link>
          )}
          {durable && read && (
            <WorkflowSwitch operator={operator} workflow={slug} enabled={read.enabled} />
          )}
        </div>
      </div>
      {durable && read && (
        <ActionsUnavailable operator={operator} workflow={slug} environment={environment} />
      )}
      {operator.dialog}
      {stale}
      <StaleNotice query={plan}>{t("descriptionsStale")}</StaleNotice>
      <PageTabs label={t("parts", { workflow: slug })} value={shown} onChange={onTab} tabs={tabs} />
    </PageBody>
  );
}

/**
 * Why a slug that neither a description nor the database gives cannot yet be said not to be
 * there: what is still read, or could not be.
 */
function NotFound({
  health,
  plan,
  workflows,
  environment,
}: {
  health: HealthCheck;
  plan: PlanRead;
  workflows: { data: unknown; isError: boolean; refetch: () => unknown };
  environment: Environment;
}) {
  const { t } = useTranslation(["workflow", "common"]);
  if (plan.isPending || (!health.data && !health.isError)) {
    return <Loading>{t("loading")}</Loading>;
  }
  if (!health.data) {
    return <LoadError onRetry={health.refetch}>{unverified()}.</LoadError>;
  }
  if (plan.isError && !plan.data) {
    return <LoadError onRetry={plan.refetch}>{t("descriptionsUnread")}</LoadError>;
  }
  const state = health.data.environment.state;
  if (state === "none") {
    return <p className="text-sm">{t("common:noApiIn", { name: environment.name })}</p>;
  }
  if (state !== "up") {
    return (
      <LoadError onRetry={health.refetch}>
        {t("noAnswer.workflow", { environment: environment.name })}
      </LoadError>
    );
  }
  // What is left: the workflows of the database, not read yet or not at all.
  return workflows.isError ? (
    <LoadError onRetry={workflows.refetch}>{t("databaseUnread")}</LoadError>
  ) : health.isError ? (
    // Not read while the check fails: the check is what to try again.
    <LoadError onRetry={health.refetch}>{unverified()}.</LoadError>
  ) : (
    <Loading>{t("loading")}</Loading>
  );
}

/**
 * Its written documentation, then how to call the route that starts it, read from the OpenAPI of
 * its API once this part is shown. Nothing is said missing before its description was read.
 */
function WorkflowDocumentation({
  plan,
  described,
  row,
  environment,
  place,
}: {
  plan: PlanRead;
  described: DescribedWorkflow | undefined;
  row: FluxRow | undefined;
  environment: Environment;
  place: EnvironmentPlace;
}) {
  const { t } = useTranslation("workflow");
  // Called over HTTP: how to call its route, as the OpenAPI of its API says.
  const http = httpTriggerOf(described && currentVersionOf(described));
  const deployment = row
    ? connectedDeployments(environment).find((item) => item.applicationId === row.application.id)
    : undefined;
  const reads = http !== undefined && row !== undefined;
  const routes = useReadApplicationRoutes(
    place.projectId,
    place.environmentId,
    row?.application.id ?? "",
    { query: { enabled: reads, retry: false, staleTime: 60_000 } },
  );
  const route = http ? routeOf(routes.data?.routes, http.method, http.path) : undefined;
  const undocumented = http && (
    <p className="text-sm text-muted-foreground">
      <Trans
        t={t}
        i18nKey="documentation.undocumented"
        values={{ route: `${http.method} ${http.path}` }}
        components={{ code: <InlineCode /> }}
      />
    </p>
  );
  return (
    <section aria-labelledby="documentation" className="flex flex-col gap-3">
      <h2 id="documentation" className="sr-only">
        {t("documentation.title")}
      </h2>
      {!plan.data ? (
        plan.isError ? (
          <LoadError onRetry={plan.refetch}>{t("documentation.unread")}</LoadError>
        ) : (
          <Loading>{t("documentation.loading")}</Loading>
        )
      ) : (
        <>
          {described?.description ? (
            <Markdown source={described.description} />
          ) : (
            <p className="text-sm text-muted-foreground">{t("documentation.none")}</p>
          )}
          {http &&
            (!reads ? (
              undocumented
            ) : routes.data ? (
              <>
                <StaleNotice query={routes}>{t("route.stale")}</StaleNotice>
                {route && deployment ? (
                  <RouteDoc
                    route={route}
                    base={environment.deployedByTool ? undefined : deployment.url}
                    place={place}
                    described={!described?.description}
                  />
                ) : (
                  undocumented
                )}
              </>
            ) : routes.isError ? (
              problemOf(routes.error) === "outdated" ? (
                undocumented
              ) : (
                <LoadError onRetry={routes.refetch}>{t("route.unread")}</LoadError>
              )
            ) : (
              <Loading>{t("route.loading")}</Loading>
            ))}
        </>
      )}
    </section>
  );
}

/** The workflow as the first API that describes it does. */
function describedOf(plan: EnvironmentPlan | undefined, slug: string) {
  for (const application of plan?.applications ?? []) {
    const found = application.plan?.workflows.find((workflow) => workflow.slug === slug);
    if (found) {
      return found;
    }
  }
  return undefined;
}

/**
 * « Masquer des statistiques » (ADR 0022): a filter of the display, kept by the tool for the
 * whole project, which the project itself never hears of.
 */
function StatisticsSetting({ projectId, slug }: { projectId: string; slug: string }) {
  const { t } = useTranslation("workflow");
  const hidden = useHiddenStats(projectId);
  const canWrite = useCanWrite();
  const toggle = useToggleHiddenStats(projectId);
  const label = useId();
  return (
    <section aria-labelledby="its-statistics" className="flex flex-col gap-2">
      <h2 id="its-statistics" className="text-base font-semibold">
        {t("statistics.title")}
      </h2>
      <div className="flex items-center gap-2 text-sm">
        <Switch
          aria-labelledby={label}
          aria-describedby={`${label}-help`}
          checked={hidden?.has(slug) ?? false}
          disabled={hidden === undefined || toggle.pending || !canWrite}
          onCheckedChange={(checked) => toggle.set(slug, checked)}
        />
        <span id={label}>{t("statistics.hide")}</span>
      </div>
      <p id={`${label}-help`} className="text-sm text-muted-foreground">
        {t("statistics.hint")}
      </p>
      {toggle.failed && (
        <p role="alert" className="text-sm text-destructive">
          {t("statistics.failed")}
        </p>
      )}
    </section>
  );
}

/**
 * The file of a workflow as its code reads, in the colours of the editor, its lines numbered: the
 * third view of its steps (#540). Read only; « Ouvrir dans l'éditeur », at the top of the page, is
 * where it is changed. As tall as the organigramme, it scrolls inside.
 */
function ReadOnlyCode({ path, text, label }: { path: string; text: string; label: string }) {
  const lines = text.endsWith("\n") ? text.slice(0, -1) : text;
  const count = lines.split("\n").length;
  return (
    <figure
      aria-label={label}
      className="max-h-[28rem] overflow-auto rounded-lg border bg-card font-mono text-xs leading-5"
    >
      <div className="flex min-w-max py-2">
        <pre
          aria-hidden
          className="sticky left-0 shrink-0 bg-card pr-3 pl-3 text-right text-muted-foreground select-none"
        >
          {Array.from({ length: count }, (_, index) => index + 1).join("\n")}
        </pre>
        <pre className="pr-4">
          <code>
            <CodeTokens code={lines} language={languageOf(path)} />
          </code>
        </pre>
      </div>
    </figure>
  );
}

/**
 * The steps of a workflow, as the branch of the environment has its code, read only (ADR 0020):
 * its organigramme, or its pile on a phone, where a chart is too wide, or its code; each part opens the editor
 * at its line (test of 2026-12-13, J19). What the environment runs
 * may be a commit behind its branch, while it deploys: the heading names the branch. Nothing
 * where the project has no repository, or where the branch has not its file; a read that fails
 * says so.
 */
function WorkflowSteps({
  project,
  environment,
  slug,
}: {
  project: Project;
  environment: Environment;
  slug: string;
}) {
  const { t } = useTranslation("workflow");
  const navigate = useNavigate();
  const phone = usePhone();
  const [view, setView] = useState<"organigram" | "pile" | "code">();
  const shown = view ?? (phone ? "pile" : "organigram");
  const repository = useGetRepository(project.id, { query: { retry: false, staleTime: 60_000 } });
  const branch = repository.data?.workspace
    ? (environment.branch ?? repository.data.workspace.defaultBranch)
    : undefined;
  const index = useReadElementIndex(
    project.id,
    { branch: branch ?? "" },
    { query: { enabled: branch !== undefined, retry: false, staleTime: 30_000 } },
  );
  // The file of its newest version: an older one kept for its runs is a copy beside it.
  let path: string | undefined;
  let newest = -1;
  for (const element of index.data?.elements ?? []) {
    if (element.kind === "workflow" && element.slug === slug && element.version > newest) {
      path = element.path;
      newest = element.version;
    }
  }
  const file = useReadRepositoryFile(
    project.id,
    { branch: branch ?? "", path: path ?? "" },
    {
      query: {
        enabled: branch !== undefined && path !== undefined,
        retry: false,
        staleTime: 30_000,
      },
    },
  );
  const content =
    file.data?.encoding === "utf-8" && file.data.content !== null ? file.data.content : undefined;
  const workflow = useMemo(
    () =>
      path === undefined || content === undefined
        ? undefined
        : readFile(path, content).elements.find(
            (element): element is IndexedWorkflow =>
              element.kind === "workflow" && element.slug === slug,
          ),
    [path, content, slug],
  );
  const nodes = useNodesOf(index.data?.elements, path);
  if (branch === undefined) return null;
  if (index.isError || file.isError) {
    return (
      <p className="text-sm text-muted-foreground">
        <Trans
          t={t}
          i18nKey="steps.unread"
          values={{ branch }}
          components={{ code: <InlineCode /> }}
        />
      </p>
    );
  }
  if (index.isPending || (path !== undefined && file.isPending)) {
    return <Loading>{t("steps.loading")}</Loading>;
  }
  if (!workflow || path === undefined || content === undefined) return null;
  const openAt = (node: OutlineNode) =>
    void navigate(projectEditorLink(project.slug, { branch, path, line: node.at.line }));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 className="text-sm font-medium">
          <Trans
            t={t}
            i18nKey="steps.title"
            values={{ branch }}
            components={{
              aside: <span className="font-normal text-muted-foreground" />,
              code: <InlineCode />,
            }}
          />
        </h3>
        <Segmented
          className="ml-auto"
          label={t("steps.view")}
          size="sm"
          value={shown}
          options={[
            { value: "organigram", label: t("steps.flowchart") },
            { value: "pile", label: t("steps.stack") },
            { value: "code", label: t("steps.code") },
          ]}
          onChange={setView}
        />
      </div>
      {/* « Ouvrir dans l'éditeur » is the main button of the page, at its top. */}
      <p className="text-sm text-muted-foreground">{t("steps.readOnly")}</p>
      <KnownNodes nodes={nodes}>
        {shown === "organigram" ? (
          // As tall as a chart reads well in a page; it scrolls inside, as in the editor.
          <div className="h-[28rem] overflow-hidden rounded-lg border">
            <Organigram workflow={workflow} text={content} selected={undefined} onSelect={openAt} />
          </div>
        ) : shown === "code" ? (
          <ReadOnlyCode path={path} text={content} label={t("steps.codeOf", { workflow: slug })} />
        ) : (
          <Pile
            workflow={workflow}
            text={content}
            label={t("steps.of", { workflow: slug })}
            inPage
            selected={undefined}
            onSelect={openAt}
          />
        )}
      </KnownNodes>
    </div>
  );
}

/**
 * When each version of a durable workflow started, read in the history of the branch the
 * environment deploys (its default branch when it names none). Nothing for a project with no
 * repository in the tool, or a branch without the workflow: the page says less, nothing fails.
 */
function useVersionHistory(
  project: Project,
  environment: Environment,
  slug: string,
  durable: boolean,
) {
  const repository = useGetRepository(project.id, { query: { retry: false, staleTime: 60_000 } });
  const branch = environment.branch ?? repository.data?.workspace?.defaultBranch;
  return useReadVersionHistory(
    project.id,
    { branch: branch ?? "", slug },
    { query: { enabled: durable && branch !== undefined, retry: false, staleTime: 60_000 } },
  );
}

/** Why a version exists, as the history of its branch says it. */
function reasonsText(started: VersionHistory["versions"][number] | undefined, complete: boolean) {
  if (!started) return "—";
  if (started.reasons === null) return complete ? i18n.t("workflow:versions.first") : "—";
  if (started.reasons.length === 0) return i18n.t("workflow:versions.raised");
  const [first, ...rest] = started.reasons.map(saidText);
  return [`${first!.charAt(0).toUpperCase()}${first!.slice(1)}`, ...rest].join(", ");
}

/**
 * The numbers of its versions, as its description, the database and the history of its branch
 * give them, newest first.
 */
function versionsOf(
  described: DescribedWorkflow | undefined,
  read: ReadWorkflow | undefined,
  history: VersionHistory | undefined,
) {
  return [
    ...new Set([
      ...(described?.versions.map((version) => version.version) ?? []),
      ...(read?.versions.map((version) => version.version) ?? []),
      ...(history?.versions.map((version) => version.version) ?? []),
    ]),
  ].toSorted((a, b) => b - a);
}

/**
 * The state of a version: the current one; an older one the project still keeps for its runs, or
 * whose code no process alive has any more (revision 14). A version the database does not know
 * yet has no state to say.
 */
function stateOf(number: number, current: number | undefined, status: string | undefined) {
  if (number === current) {
    return i18n.t("workflow:versions.state.current");
  }
  if (status === undefined) {
    return "—";
  }
  return i18n.t(
    status === "retired" ? "workflow:versions.state.retired" : "workflow:versions.state.draining",
  );
}

/** Its versions, the current one first: what started each, what each emitted and waited for. */
function Versions({
  numbers,
  described,
  read,
  history,
}: {
  /** Their numbers, newest first. */
  numbers: number[];
  described: DescribedWorkflow | undefined;
  read: ReadWorkflow | undefined;
  history: VersionHistory | undefined;
}) {
  const { t } = useTranslation("workflow");
  // The database decides which version new runs take: the code of one app may be behind.
  const current = read?.currentVersion ?? described?.version;
  return (
    // Wider than a phone: it scrolls, and the keyboard reaches it to scroll it.
    <div
      tabIndex={0}
      role="region"
      aria-label={t("versions.its")}
      className="overflow-x-auto rounded-xl border outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-scroll=""
    >
      <table className="w-full text-sm">
        <thead className="border-b text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">{t("versions.version")}</th>
            <th className="px-3 py-2 font-medium">{t("versions.stateLabel")}</th>
            <th className="px-3 py-2 font-medium">{t("versions.unfinished")}</th>
            <th className="px-3 py-2 font-medium">{t("versions.why")}</th>
            <th className="px-3 py-2 font-medium">{t("versions.commit")}</th>
            <th className="px-3 py-2 font-medium">{t("versions.trigger")}</th>
            <th className="px-3 py-2 font-medium">{t("does.emits")}</th>
            <th className="px-3 py-2 font-medium">{t("does.waitsFor")}</th>
            <th className="px-3 py-2 font-medium">{t("versions.created")}</th>
          </tr>
        </thead>
        <tbody>
          {numbers.map((number) => {
            const told = described?.versions.find((version) => version.version === number);
            const kept = read?.versions.find((version) => version.version === number);
            const started = history?.versions.find((version) => version.version === number);
            return (
              <tr key={number} className="border-b last:border-0">
                <td className="px-3 py-2 font-mono whitespace-nowrap">v{number}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {stateOf(number, current, kept?.status)}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {kept?.unfinished === undefined ? "—" : formatCount(kept.unfinished)}
                </td>
                <td className="px-3 py-2">{reasonsText(started, history?.complete ?? false)}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {started ? (
                    <>
                      <Tooltip content={started.commit}>
                        <abbr className="font-mono text-xs no-underline">
                          {started.commit.slice(0, 7)}
                        </abbr>
                      </Tooltip>{" "}
                      <span className="text-muted-foreground">
                        · <Time value={started.at} />
                      </span>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-3 py-2">{triggerText(told?.trigger ?? kept?.trigger)}</td>
                <td className="px-3 py-2 font-mono text-xs">
                  {told ? told.emits.join(", ") || "—" : "—"}
                </td>
                <td className="px-3 py-2 font-mono text-xs">
                  {told ? told.waits.join(", ") || "—" : "—"}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <Time value={kept?.createdAt ?? null} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
