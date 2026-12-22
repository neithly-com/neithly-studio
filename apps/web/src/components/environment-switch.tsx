import { Menu } from "@base-ui/react/menu";
import type { EnvironmentProblem } from "@repo/schemas";
import { Link, useParams } from "@tanstack/react-router";
import { Check, ChevronsUpDown, Layers } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useListProjects, useReadEnvironmentHealth } from "#src/api/generated/api";
import type { Environment, EnvironmentHealth, Project } from "#src/api/generated/api.schemas";
import { OUTAGE_LOOK, useDeploying } from "#src/components/environment-outage";
import { type ApplicationLook, StateDisc } from "#src/components/sidebar-place";
import { CutText } from "#src/components/ui/cut-text";
import { MenuPopup, MenuRoot, menuItem } from "#src/components/ui/menu";
import { Tooltip } from "#src/components/ui/tooltip";
import { i18n } from "#src/i18n/i18n";
import { inDesktop } from "#src/lib/desktop";
import { outageKindOf, outageOf, outageWord } from "#src/lib/environment";
import { type EnvironmentSlugs, overviewLink, placeOf, runsLink } from "#src/lib/links";
import { POLL_MS } from "#src/lib/polling";
import { failuresOf } from "#src/lib/runs/calls";
import { accentOf, PLACE_ICON } from "#src/lib/ui/appearance";
import { ROOMY, useMediaQuery } from "#src/lib/ui/media";
import { cn } from "#src/lib/utils";

/** The environments not shown are read less often: their state is a hint, not the page. */
const OTHER_POLL_MS = 30_000;

const DISC = {
  deploying: "spin",
  offline: "cross",
  unreadable: "warn",
  none: null,
} as const;

/** How an environment is doing as a whole, from the health of its applications. */
export function overallOf(
  health: EnvironmentHealth | undefined,
  failed: boolean,
  deploying = false,
): ApplicationLook {
  // A check that failed keeps the data of the one before, which is no longer known to hold.
  if (failed) {
    return {
      tone: "text-status-waiting",
      disc: "question",
      words: i18n.t("environments:overall.notChecked"),
      short: i18n.t("environments:overall.notChecked"),
    };
  }
  if (!health) {
    return {
      tone: "text-muted-foreground",
      disc: "dots",
      words: i18n.t("environments:overall.checkingNow"),
      short: i18n.t("environments:overall.checking"),
    };
  }
  const outage = outageOf(health, deploying);
  // « No application » is not said of web apps that answer: they have no API, and are there.
  if (outage && !(outage.kind === "none" && health.applications.length > 0)) {
    const word = outageWord(outage.kind);
    return {
      tone: OUTAGE_LOOK[outage.kind].tone,
      disc: DISC[outage.kind],
      words: word,
      short: word,
    };
  }
  const down = health.applications.filter((application) => application.state !== "up");
  if (down.length === 0) {
    return {
      tone: "text-status-completed",
      disc: null,
      words: i18n.t("environments:overall.up"),
      short: i18n.t("environments:overall.up"),
    };
  }
  const first = down[0]!;
  const words = i18n.t("environments:overall.some", {
    up: health.applications.length - down.length,
    total: health.applications.length,
  });
  const kind = outageKindOf(first.state as EnvironmentProblem);
  return {
    tone: OUTAGE_LOOK[kind].tone,
    disc: first.state === "refused" ? "key" : DISC[kind],
    words,
    short: outageWord(kind),
  };
}

/**
 * The environment of the page among those of its project: one link each, to the same page in
 * that environment, the one of the page marked current. A list of links, not radio buttons: each
 * goes to another page.
 */
export function EnvironmentSwitch({ place }: { place: EnvironmentSlugs }) {
  const { t } = useTranslation(["environments", "common"]);
  const projects = useListProjects();
  const roomy = useMediaQuery(ROOMY);
  const project = projects.data?.projects.find((candidate) => candidate.slug === place.project);
  if (!project || project.environments.length === 0) {
    return null;
  }
  const current = project.environments.find((item) => item.slug === place.environment);
  // The four of a project hold beside the crumbs from 1 280 px only (a tablet squeezed its crumbs
  // to nothing), and more than four nowhere: the menu then. Rendered only where they show, the
  // segments read the health of their environments only there.
  if (roomy && project.environments.length <= 4) {
    return (
      <ul
        aria-label={t("common:words.environment")}
        className="flex min-w-0 items-center gap-0.5 rounded-md border p-0.5"
      >
        {project.environments.map((environment) => (
          <Segment
            key={environment.id}
            project={project}
            environment={environment}
            current={environment === current}
          />
        ))}
      </ul>
    );
  }
  if (!current) {
    return null;
  }
  // The environment of the page alone, which opens the others.
  return (
    <MenuRoot>
      <Menu.Trigger
        aria-label={t("switch.label", { name: current.name })}
        // Its height from its line, never fixed: a box of a fixed height in the sticky header makes
        // Chromium scroll the page as it takes the focus.
        className="hit-area flex items-center gap-1 rounded-md border px-2 py-0.5 text-sm leading-6 font-medium [&_svg]:size-3.5"
      >
        <CutText title={current.name} className="max-w-[8rem] truncate">
          {current.name}
        </CutText>
        <ChevronsUpDown aria-hidden className="text-muted-foreground" />
      </Menu.Trigger>
      <MenuPopup className="w-56">
        {project.environments.map((environment) => (
          <SwitchItem
            key={environment.id}
            project={project}
            environment={environment}
            current={environment === current}
          />
        ))}
      </MenuPopup>
    </MenuRoot>
  );
}

/**
 * The failures of an environment in its last hours, beside its name: the count, then what it
 * counts for a screen reader, apart from the name: « Production 2 échecs en 24 h ».
 */
export function FailureCount({ failed, hours }: { failed: number; hours: number }) {
  const { t } = useTranslation("environments");
  return (
    <span className="font-mono text-xs text-status-failed">
      {" "}
      {failed} <span className="sr-only">{t("failuresAfterCount", { count: failed, hours })}</span>
    </span>
  );
}

function Segment({
  project,
  environment,
  current,
}: {
  project: Project;
  environment: Environment;
  current: boolean;
}) {
  const { t } = useTranslation(["environments", "common"]);
  const other = placeOf(project, environment);
  const health = useReadEnvironmentHealth(other.projectId, other.environmentId, {
    // Read again at its pace: a failed read is said at once, not tried three times first.
    query: { retry: false, refetchInterval: current ? POLL_MS.environment : OTHER_POLL_MS },
  });
  const deploying = useDeploying(
    project.id,
    environment,
    !health.isError && outageOf(health.data, false) !== undefined,
  );
  const look = overallOf(health.data, health.isError, deploying);
  const recent =
    !health.isError && health.data?.environment.state === "up"
      ? health.data.environment.recent
      : null;
  const failing = recent && failuresOf(recent) > 0 ? recent : null;
  const params = useParams({ strict: false }) as { runId?: string };
  const accent = accentOf(environment);
  const Icon = environment.icon ? PLACE_ICON[environment.icon] : Layers;
  const said = t("common:labelled", {
    label: environment.name,
    text: failing
      ? t("overall.withFailures", {
          state: look.words,
          count: failuresOf(failing),
          hours: failing.hours,
        })
      : look.words,
  });
  const className = cn(
    "hit-area flex min-w-0 items-center gap-1.5 rounded px-2 py-0.5 text-sm leading-5 text-muted-foreground transition-colors hover:text-foreground [&_svg]:size-3.5",
    current && "bg-sidebar-accent font-medium text-foreground",
    current && accent && cn(accent.tint, accent.text),
  );
  const content = (
    <>
      <span aria-hidden className="relative flex shrink-0">
        <Icon className={look.tone} />
        <StateDisc
          disc={look.disc}
          className="-right-0.5 -bottom-0.5 size-2 ring-1 ring-background"
        />
      </span>
      {/* Its name is its visible text, then what a screen reader also says: the visible text
          comes first in it, whole, as a voice control reads it. */}
      <CutText title={environment.name} className="truncate">
        {environment.name}
      </CutText>
      {!current && failing && <FailureCount failed={failuresOf(failing)} hours={failing.hours} />}
      <span className="sr-only">: {look.words}</span>
    </>
  );
  // Local is read from the desktop application only (ADR 0054): greyed in a browser.
  if (environment.readByBrowser && !inDesktop()) {
    return (
      <li className="min-w-0">
        <Tooltip content={t("local.desktopOnly.switch")}>
          <span
            aria-disabled="true"
            className={cn(className, "cursor-not-allowed opacity-50 hover:text-muted-foreground")}
          >
            {content}
          </span>
        </Tooltip>
      </li>
    );
  }
  return (
    <li className="min-w-0">
      <Tooltip content={said}>
        {params.runId ? (
          // A run is in one environment: in another, the runs of the same page.
          <Link
            {...runsLink(other)}
            aria-current={current ? "page" : undefined}
            className={className}
          >
            {content}
          </Link>
        ) : (
          <Link
            to="."
            params={(previous: Record<string, string>) => ({
              ...previous,
              environment: environment.slug,
            })}
            search={(previous: Record<string, unknown>) => ({
              ...previous,
              run: undefined,
              after: undefined,
            })}
            aria-current={current ? "page" : undefined}
            className={className}
          >
            {content}
          </Link>
        )}
      </Tooltip>
    </li>
  );
}

/**
 * An environment of the menu. Local is read from the desktop application only (ADR 0054): in a
 * browser it stays in sight, off, and its tooltip says why.
 */
function SwitchItem({
  project,
  environment,
  current,
}: {
  project: Project;
  environment: Environment;
  current: boolean;
}) {
  const { t } = useTranslation("environments");
  const desktopOnly = environment.readByBrowser && !inDesktop();
  const item = (
    <Menu.Item
      className={cn(menuItem, desktopOnly && "opacity-50")}
      disabled={desktopOnly}
      render={<Link {...overviewLink(placeOf(project, environment))} />}
    >
      <CutText title={environment.name} className="min-w-0 flex-1 truncate">
        {environment.name}
      </CutText>
      {current && <Check aria-label={t("switch.current")} className="size-4" />}
    </Menu.Item>
  );
  return desktopOnly ? <Tooltip content={t("local.desktopOnly.switch")}>{item}</Tooltip> : item;
}
