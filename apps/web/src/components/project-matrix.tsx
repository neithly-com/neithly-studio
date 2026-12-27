import type { EnvironmentProblem } from "@repo/schemas";
import { useQueries } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Layers, Lock, Settings } from "lucide-react";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  getReadEnvironmentHealthQueryOptions,
  useGetRepository,
  useReadCommitDates,
} from "#src/api/generated/api";
import type {
  Application,
  Environment,
  EnvironmentHealth,
  Project,
  Repository,
} from "#src/api/generated/api.schemas";
import { OutageIcon, useDeploying, useFailedDeploy } from "#src/components/environment-outage";
import { FailureCount, overallOf } from "#src/components/environment-switch";
import { OUTAGE_TAG_ICONS, toneOf } from "#src/components/outage-tag";
import { type ApplicationLook, lookOf, StateDisc } from "#src/components/sidebar-place";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { CutText } from "#src/components/ui/cut-text";
import { Tag } from "#src/components/ui/tag";
import { sentenceLink, textLink } from "#src/components/ui/text-link";
import { Tooltip } from "#src/components/ui/tooltip";
import { i18n } from "#src/i18n/i18n";
import { FAMILY_ICONS, FAMILY_LABELS } from "#src/lib/application-family";
import { byGroup } from "#src/lib/application-groups";
import { awaitsTheTool, useFrameworkOf } from "#src/lib/applications-read";
import { commitLink } from "#src/lib/commit-link";
import {
  defaultEnvironmentOf,
  outageKindOf,
  outageOf,
  outageWord,
  problemSaid,
} from "#src/lib/environment";
import {
  applicationLink,
  type EnvironmentPlace,
  environmentSettingsLink,
  overviewLink,
  placeOf,
} from "#src/lib/links";
import { POLL_MS } from "#src/lib/polling";
import { useCanWrite } from "#src/lib/rights";
import { failuresOf } from "#src/lib/runs/calls";
import { PLACE_ICON } from "#src/lib/ui/appearance";
import { cn } from "#src/lib/utils";

export type Health = { data: EnvironmentHealth | undefined; failed: boolean };

/** The health of each environment of a project, read at the pace of the sidebar. */
export function useHealths(project: Project): Health[] {
  return useQueries({
    queries: project.environments.map((environment) =>
      getReadEnvironmentHealthQueryOptions(project.id, environment.id, {
        query: { retry: false, refetchInterval: POLL_MS.environment },
      }),
    ),
    combine: (results) => results.map((result) => ({ data: result.data, failed: result.isError })),
  });
}

const deploymentOf = (environment: Environment, applicationId: string) =>
  environment.deployments.find((deployment) => deployment.applicationId === applicationId);

/**
 * The view of a project: its applications (rows, in the order declared) by its environments
 * (columns), each cell how that application does there; then the applications as the repository
 * has them. On a phone, one card per application.
 */
export function ProjectMatrix({ project }: { project: Project }) {
  const { t } = useTranslation(["projects", "common"]);
  const healths = useHealths(project);
  const frameworkOf = useFrameworkOf(project.id);
  // Where the settings of an application open: its page in the environment the project lands on.
  const landing = defaultEnvironmentOf(project);
  const home = landing ? placeOf(project, landing) : undefined;
  const repository = useGetRepository(project.id, {
    query: { retry: false, staleTime: 60_000 },
  }).data;
  const remote = repository?.remote;
  // When the commit each environment runs was made: the date of its last update (VP-1). A commit
  // the repository lacks has none, and shows alone.
  const commits = [
    ...new Set(
      healths.flatMap(
        (health) =>
          health.data?.applications.flatMap((application) => application.commit ?? []) ?? [],
      ),
    ),
  ]
    .toSorted()
    .slice(0, 20);
  const dates = useReadCommitDates(
    project.id,
    { shas: commits.join(",") },
    {
      query: {
        enabled: commits.length > 0 && repository?.createdAt != null,
        retry: false,
        staleTime: Infinity,
      },
    },
  ).data?.dates;
  // Those on their own, then each group under its name: in the table and in the cards.
  const groups = byGroup(project.applications);
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="matrix" className="flex flex-col gap-3">
        <h2 id="matrix" className="text-base font-semibold">
          {t("matrix.title")}
        </h2>
        {project.environments.length === 0 ? null : (
          <>
            <SidewaysFrame>
              {/* The frame draws the bottom line: the last row draws none of its own. */}
              <table className="w-full border-separate border-spacing-0 text-sm [&>tbody:last-child>tr:last-child>*]:border-b-0">
                <thead>
                  <tr>
                    <th
                      scope="col"
                      className="sticky left-0 z-1 w-56 min-w-48 border-b bg-card px-3 py-2 text-left text-xs font-medium text-muted-foreground"
                    >
                      {t("matrix.application")}
                    </th>
                    {project.environments.map((environment, index) => (
                      <th
                        key={environment.id}
                        scope="col"
                        // On a touch screen, room above for the target of 44 px of its gear: the
                        // scroller of the table would cut it. Its width holds an address on one
                        // line: past a few environments, the table scrolls rather than squeezing.
                        className="min-w-64 border-b border-l bg-card px-3 py-2 text-left align-top font-normal pointer-coarse:pt-4"
                      >
                        <EnvironmentHead
                          project={project}
                          environment={environment}
                          health={healths[index]!}
                        />
                      </th>
                    ))}
                  </tr>
                </thead>
                {/* Each group under a row of its name. */}
                {groups.map(({ group, applications }) => (
                  <tbody key={group ?? ""}>
                    {group !== null && (
                      <tr>
                        <th
                          scope="colgroup"
                          colSpan={project.environments.length + 1}
                          className="border-b bg-muted/40 px-3 py-1.5 text-left text-xs font-medium text-muted-foreground"
                        >
                          {group}
                        </th>
                      </tr>
                    )}
                    {applications.map((application) => (
                      <tr key={application.id}>
                        <th
                          scope="row"
                          className="sticky left-0 z-1 border-b bg-card px-3 py-3 text-left align-top font-normal"
                        >
                          <ApplicationHead
                            application={application}
                            framework={frameworkOf(application.id)}
                            home={home}
                          />
                        </th>
                        {project.environments.map((environment, index) => (
                          <td
                            key={environment.id}
                            className="border-b border-l px-3 py-3 align-top"
                          >
                            <Cell
                              project={project}
                              environment={environment}
                              application={application}
                              health={healths[index]!}
                              remote={remote}
                              dates={dates}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </SidewaysFrame>
            {/* A phone: one card per application, one line per environment. */}
            <ul className="flex flex-col gap-3 @2xl/page:hidden">
              {groups.flatMap(({ group, applications }) => [
                ...(group === null
                  ? []
                  : [
                      <li
                        key={`group:${group}`}
                        aria-hidden
                        className="-mb-1 px-1 text-xs font-medium text-muted-foreground"
                      >
                        {group}
                      </li>,
                    ]),
                ...applications.map((application) => (
                  <li
                    key={application.id}
                    className="flex flex-col gap-3 rounded-xl border bg-card p-3"
                  >
                    <ApplicationHead
                      application={application}
                      framework={frameworkOf(application.id)}
                      home={home}
                    />
                    <ul className="flex flex-col divide-y">
                      {project.environments.map((environment, index) => (
                        <li
                          key={environment.id}
                          className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0"
                        >
                          <span className="text-xs font-medium text-muted-foreground">
                            {environment.name}
                          </span>
                          <Cell
                            project={project}
                            environment={environment}
                            application={application}
                            health={healths[index]!}
                            remote={remote}
                            dates={dates}
                          />
                        </li>
                      ))}
                    </ul>
                  </li>
                )),
              ])}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

/**
 * The frame of the table, which scrolls sideways when its environments do not fit: while some are
 * hidden at its right, a fade says so and an arrow brings the next one.
 */
function SidewaysFrame({ children }: { children: ReactNode }) {
  const { t } = useTranslation("projects");
  const [more, setMore] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const arrow = useRef<HTMLButtonElement>(null);
  const watch = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    scroller.current = element;
    const measure = () => {
      // A pixel of slack: a zoomed page leaves fractions of one at the end of the scroll.
      const hidden = element.scrollWidth - element.clientWidth - element.scrollLeft > 1;
      // The arrow goes away at the end: its focus stays on what it scrolled.
      if (!hidden && arrow.current === document.activeElement) element.focus();
      setMore(hidden);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    // The table too: an environment added widens it, not its frame.
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    element.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", measure);
    };
  }, []);
  const next = () => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // One column of an environment, its `min-w-64`.
    const column = 16 * Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    scroller.current?.scrollBy({ left: column, behavior: reduced ? "instant" : "smooth" });
  };
  return (
    <div className="relative hidden min-w-0 @2xl/page:block">
      {/* Relative: what is positioned in its cells (the words of a screen reader) scrolls with
          them, inside, rather than widening the page past its right edge. */}
      <div
        ref={watch}
        tabIndex={-1}
        className="relative overflow-x-auto overscroll-x-contain rounded-xl border outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {children}
      </div>
      {more && (
        <>
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-px right-px z-2 w-20 rounded-r-xl bg-linear-to-l from-background to-transparent"
          />
          <Tooltip content={t("matrix.next")}>
            <Button
              ref={arrow}
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={t("matrix.next")}
              onClick={next}
              className="absolute top-1/2 right-2 z-3 -translate-y-1/2 rounded-full bg-card dark:bg-card"
            >
              <ChevronRight aria-hidden />
            </Button>
          </Tooltip>
        </>
      )}
    </div>
  );
}

function ApplicationHead({
  application,
  framework,
  home,
}: {
  application: Application;
  /** What its code says it is made with: « NestJS », « FastAPI »… */
  framework: string | undefined;
  /** The place its settings open in: its tab of settings, from the gear. */
  home: EnvironmentPlace | undefined;
}) {
  const { t } = useTranslation("projects");
  const kind = FAMILY_LABELS[application.type];
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <span className="font-medium">{application.name}</span>
        {home && (
          <Link
            {...applicationLink(home, application.slug)}
            search={{ tab: "settings" }}
            aria-label={t("matrix.settingsOf", { name: application.name })}
            title={t("matrix.settingsOf", { name: application.name })}
            className="hit-area ml-auto text-muted-foreground hover:text-foreground [&_svg]:size-3.5"
          >
            <Settings aria-hidden />
          </Link>
        )}
      </div>
      <span className="text-xs text-muted-foreground">
        {framework === undefined ? kind : `${kind} (${framework})`}
      </span>
      <span className="font-mono text-xs text-muted-foreground">apps/{application.slug}</span>
    </div>
  );
}

/** Whether a look is that of an application that answers. */
const isUp = (look: ApplicationLook) => look.tone === "text-status-completed" && look.disc === null;

/** The look of an environment that answers with the code before a failed deploy. */
const deployFailedLook = (up: ApplicationLook): ApplicationLook => ({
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

function EnvironmentHead({
  project,
  environment,
  health,
}: {
  project: Project;
  environment: Environment;
  health: Health;
}) {
  const { t } = useTranslation(["projects", "common"]);
  const place = placeOf(project, environment);
  const deploying = useDeploying(
    project.id,
    environment,
    !health.failed && outageOf(health.data, false) !== undefined,
  );
  const failedDeploy = useFailedDeploy(project.id, environment);
  const overall = overallOf(health.data, health.failed, deploying);
  // An environment that answers with the code before a failed deploy is not « Responding ».
  const look =
    failedDeploy?.runs != null && !deploying && isUp(overall) ? deployFailedLook(overall) : overall;
  const found = health.failed ? undefined : outageOf(health.data, deploying);
  const webOnly = found?.kind === "none" && (health.data?.applications.length ?? 0) > 0;
  const outage = webOnly ? undefined : found;
  const EnvironmentIcon = environment.icon ? PLACE_ICON[environment.icon] : Layers;
  const recent =
    !health.failed && health.data?.environment.state === "up"
      ? health.data.environment.recent
      : null;
  const down =
    health.failed || deploying
      ? []
      : (health.data?.applications.filter((application) => application.state !== "up") ?? []);
  const first = down[0];
  const firstName = first
    ? project.applications.find((application) => application.id === first.applicationId)?.name
    : undefined;
  const detail = `${look.words}${
    down.length > 0 && down.length < (health.data?.applications.length ?? 0) && firstName
      ? ` · ${t("common:labelled", { label: firstName, text: outageWord(outageKindOf(first!.state as EnvironmentProblem)).toLowerCase() })}`
      : ""
  }`;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <span aria-hidden className="relative flex shrink-0">
          <EnvironmentIcon className={cn("size-3.5", look.tone)} />
          <StateDisc disc={look.disc} className="-right-0.5 -bottom-0.5 size-2" />
        </span>
        <Link
          {...overviewLink(place)}
          className="hit-area font-medium underline-offset-4 hover:underline"
        >
          {environment.name}
        </Link>
        {environment.protected && (
          <Lock
            aria-label={t("matrix.protected")}
            role="img"
            className="size-3 shrink-0 text-muted-foreground"
          />
        )}
        {/* The state in a badge beside the name, as short as a status; the sentence, and the first
            application that does not answer, in its tooltip (feedback VP-1). */}
        <Tooltip content={detail}>
          {/* Short of room, it gives way before the name and the gear. Its text clamps to one line
              and breaks anywhere instead of `truncate`: a text that cannot wrap would widen the
              column (its minimum width) and scroll the table (#2196). */}
          <Tag
            tone={toneOf(look)}
            icon={outage && OUTAGE_TAG_ICONS[outage.kind]}
            className="min-w-0 [&>span]:line-clamp-1 [&>span]:break-all [&>span]:whitespace-normal!"
          >
            {look.short}
            {detail !== look.short && <span className="sr-only">{` : ${detail}`}</span>}
          </Tag>
        </Tooltip>
        {recent && failuresOf(recent) > 0 && (
          <FailureCount failed={failuresOf(recent)} hours={recent.hours} />
        )}
        <Link
          {...environmentSettingsLink(place)}
          aria-label={t("matrix.settingsOf", { name: environment.name })}
          title={t("matrix.settingsOf", { name: environment.name })}
          className="hit-area ml-auto shrink-0 text-muted-foreground hover:text-foreground [&_svg]:size-3.5"
        >
          <Settings aria-hidden />
        </Link>
      </div>
      {environment.branch !== null && (
        <Tooltip content={t("matrix.branchOf")}>
          <p className="font-mono text-xs text-muted-foreground">{environment.branch}</p>
        </Tooltip>
      )}
    </div>
  );
}

function Cell({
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
