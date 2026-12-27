import { Link, type LinkProps } from "@tanstack/react-router";
import { CircleAlert, CircleCheck, CircleHelp, CodeXml, List, Settings2 } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { Environment, Project } from "#src/api/generated/api.schemas";
import { OutageIcon, useDeploying } from "#src/components/environment-outage";
import { type EnvironmentSummary, isUnasked, summaryOf } from "#src/components/environment-state";
import { LastOpened } from "#src/components/last-opened";
import { ProjectMark } from "#src/components/place-mark";
import { useEnvironmentHealth } from "#src/components/sidebar-place";
import { Spinner } from "#src/components/ui/busy";
import { buttonVariants } from "#src/components/ui/button";
import { CutText } from "#src/components/ui/cut-text";
import { textLink } from "#src/components/ui/text-link";
import { Tooltip } from "#src/components/ui/tooltip";
import { defaultEnvironmentOf, outageOf } from "#src/lib/environment";
import { formatCount } from "#src/lib/format";
import {
  overviewLink,
  placeOf,
  projectEditorLink,
  projectLink,
  projectSettingsLink,
  runsLink,
} from "#src/lib/links";
import { projectImageUrl } from "#src/lib/project-images";
import { accentOf, PLACE_COLOR } from "#src/lib/ui/appearance";
import { useInView } from "#src/lib/ui/in-view";
import { cn } from "#src/lib/utils";

/**
 * A link of a line of text: 24 px tall at least with a mouse, 44 px on a touch screen. Its colour
 * changes in a moment under the pointer; pressed, at once: a tap has no hover.
 */
const lineLink =
  "inline-flex min-h-[max(1.5rem,24px)] items-center transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11 hover:underline active:underline active:transition-none";

/**
 * The card of a project on the home page (P2 C of the big test): a banner in its colour, its mark
 * over the edge, its name, its tags, what it is for, a pill per environment, when it was last
 * opened and the ways to its editor, the runs of its Dev and its settings.
 */
export function ProjectCard({
  project,
  heading: Heading = "h2",
}: {
  project: Project;
  /** `h3` under the heading of its group. */
  heading?: "h2" | "h3";
}) {
  const { t } = useTranslation(["projects", "common"]);
  const color = project.color ? PLACE_COLOR[project.color] : undefined;
  const bannerUrl = projectImageUrl(project, "banner");
  const dev = defaultEnvironmentOf(project);
  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
      <div
        aria-hidden
        className={cn(
          "relative h-18 shrink-0 overflow-hidden",
          color ? cn(color.tint, color.text) : "bg-muted text-muted-foreground",
        )}
      >
        {/* A fine dot pattern, in the colour of the project. */}
        <div className="absolute inset-0 bg-[radial-gradient(currentColor_1px,transparent_1.5px)] [background-size:12px_12px] opacity-20" />
        {/* Its banner image, when it has one, over the colour and the dots. */}
        {bannerUrl && (
          <img src={bannerUrl} alt="" className="absolute inset-0 size-full object-cover" />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 px-4 pb-3">
        {/* Its mark over the edge of the banner, in a ring of the card: a tint alone would let the
            banner through. Positioned, it is drawn after the banner, which is too. */}
        <span className="relative -mt-5 self-start rounded-[10px] bg-card ring-3 ring-card">
          <ProjectMark
            project={project}
            className="size-10 rounded-[10px] text-base [&_svg]:size-5!"
          />
        </span>
        <Heading className="min-w-0 text-base font-semibold">
          <Link {...projectLink(project.slug)} className={cn(lineLink, textLink, "max-w-full")}>
            <CutText className="truncate" title={project.name}>
              {project.name}
            </CutText>
          </Link>
        </Heading>
        {project.tags.length > 0 && (
          <ul
            aria-label={t("card.tags", { name: project.name })}
            className="flex min-w-0 flex-wrap gap-1.5"
          >
            {project.tags.map((tag) => (
              <CutText
                as="li"
                key={tag}
                title={tag}
                className="max-w-full truncate rounded-md border border-primary/25 bg-primary/10 px-1.5 text-xs leading-5 font-medium"
              >
                {tag}
              </CutText>
            ))}
          </ul>
        )}
        {project.description !== "" && (
          // Two lines of it: the whole in its tooltip.
          <CutText
            as="p"
            className="line-clamp-2 text-sm text-muted-foreground"
            title={project.description}
          >
            {project.description}
          </CutText>
        )}
        {project.environments.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("card.noEnvironment")}</p>
        ) : (
          <EnvironmentPills project={project} />
        )}
        <div className="mt-auto flex min-w-0 items-center gap-2 border-t pt-2">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">
            {project.lastOpened ? (
              <LastOpened opened={project.lastOpened} place="card" />
            ) : (
              t("card.neverOpened")
            )}
          </p>
          <div
            role="group"
            aria-label={t("card.links", { name: project.name })}
            className="flex shrink-0"
          >
            <QuickLink
              link={projectEditorLink(project.slug)}
              label={t("common:nav.editor")}
              project={project.name}
              icon={<CodeXml aria-hidden />}
            />
            {dev && (
              <QuickLink
                link={runsLink(placeOf(project, dev))}
                label={t("card.runsOf", { name: dev.name })}
                project={project.name}
                icon={<List aria-hidden />}
              />
            )}
            <QuickLink
              link={projectSettingsLink(project.slug)}
              label={t("common:nav.settings")}
              project={project.name}
              icon={<Settings2 aria-hidden />}
            />
          </div>
        </div>
      </div>
    </li>
  );
}

/**
 * A way to a page of the project, as an icon: its name in its tooltip, with the project's for a
 * screen reader, among the same links of the other cards.
 */
export function QuickLink({
  link,
  label,
  project,
  icon,
}: {
  link: LinkProps;
  label: string;
  project: string;
  icon: ReactNode;
}) {
  const { t } = useTranslation("projects");
  return (
    <Tooltip content={label}>
      <Link
        {...link}
        aria-label={t("card.linkOf", { link: label, project })}
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon-xs" }),
          "text-muted-foreground",
        )}
      >
        {icon}
      </Link>
    </Tooltip>
  );
}

/** The environments a card shows, at most: Dev, Staging and Production as the project comes. */
const SHOWN_ENVIRONMENTS = 3;

/**
 * The environments of a project on one line (feedback p. 3): those it deploys, Local left out
 * (each person's own), three at most, then « +N » to the page of the project, which shows them
 * all.
 */
function EnvironmentPills({ project }: { project: Project }) {
  const { t } = useTranslation("projects");
  const deployed = project.environments.filter((environment) => environment.slug !== "local");
  const shown = deployed.slice(0, SHOWN_ENVIRONMENTS);
  const others = deployed.length - shown.length;
  return (
    <ul
      aria-label={t("card.environments", { name: project.name })}
      className="flex min-w-0 flex-nowrap gap-1.5"
    >
      {shown.map((environment) => (
        <EnvironmentPill key={environment.id} project={project} environment={environment} />
      ))}
      {others > 0 && (
        <li className="shrink-0">
          <Link
            {...projectLink(project.slug)}
            aria-label={t("card.allEnvironments", { count: others, name: project.name })}
            className="inline-flex min-h-[max(1.5rem,24px)] items-center rounded-full border px-2 text-xs font-medium text-muted-foreground tabular-nums transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 active:transition-none pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center"
          >
            +{formatCount(others)}
          </Link>
        </li>
      )}
    </ul>
  );
}

/**
 * An environment on the card of its project: a dot of its colour, its name, and what needs a look
 * (its failures, or what does not answer); all of it in its tooltip and, after its name, for a
 * screen reader. A link to its dashboard. Its accessible name comes from its content, never an
 * `aria-label`: a label must hold the text shown (WCAG 2.5.3, axe `label-content-name-mismatch`).
 */
function EnvironmentPill({ project, environment }: { project: Project; environment: Environment }) {
  const { t } = useTranslation(["projects", "common"]);
  const ids = placeOf(project, environment);
  // Only a pill on screen reads its state: a home page of 200 projects made 800 reads at its opening.
  const [watch, inView] = useInView<HTMLAnchorElement>();
  const health = useEnvironmentHealth(ids, inView);
  const deploying = useDeploying(
    project.id,
    environment,
    !health.isError && outageOf(health.data, false) !== undefined,
    inView,
  );
  const summary = summaryOf(health.data, health.isError, deploying);
  // Not asked yet (off screen): the name alone, with the room of its mark, and nothing said of a check.
  const unasked = isUnasked(health);
  const label = unasked
    ? environment.name
    : t("common:labelled", { label: environment.name, text: summary.text });
  return (
    // Grown from nothing, each to its own width at most: the room is shared out evenly, so a long
    // name gives way before a short one, and never past its dot and its mark.
    <li className="max-w-fit min-w-16 grow basis-0">
      {/* Its name can be cut: the whole name is the title of its text, the whole state its tooltip. */}
      <Tooltip content={label}>
        <Link
          {...overviewLink(ids)}
          ref={watch}
          className="inline-flex min-h-[max(1.5rem,24px)] max-w-full items-center gap-1.5 rounded-full border px-2 text-xs font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:transition-none pointer-coarse:min-h-11"
        >
          <span
            aria-hidden
            className={cn(
              "size-2 shrink-0 rounded-full",
              accentOf(environment)?.swatch ?? "bg-muted-foreground",
            )}
          />
          <CutText title={environment.name} className="truncate">
            {environment.name}
          </CutText>
          {unasked ? (
            <span aria-hidden className="size-3.5 shrink-0" />
          ) : (
            <SummaryMark summary={summary} />
          )}
          {!unasked && (
            <span className="sr-only">{t("common:afterLabel", { text: summary.text })}</span>
          )}
        </Link>
      </Tooltip>
    </li>
  );
}

/** What a pill shows of how its environment is doing: its failures as a count, or an icon. */
function SummaryMark({ summary }: { summary: EnvironmentSummary }) {
  switch (summary.kind) {
    case "up":
      return summary.failed > 0 ? (
        <span
          aria-hidden
          className="rounded-full bg-status-failed/15 px-1.5 leading-4 font-semibold text-status-failed tabular-nums"
        >
          {formatCount(summary.failed)}
        </span>
      ) : (
        <CircleCheck aria-hidden className="size-3.5 shrink-0 text-status-completed" />
      );
    case "checking":
      // Still asked: it turns, then gives way to the state found (feedback p. 3).
      return <Spinner className="size-3.5 text-muted-foreground" />;
    case "unverified":
      return <CircleHelp aria-hidden className="size-3.5 shrink-0 text-status-failed" />;
    case "none":
    case "problem":
      return summary.outage ? (
        <OutageIcon kind={summary.outage} className="size-3.5 shrink-0" />
      ) : (
        <CircleAlert aria-hidden className="size-3.5 shrink-0 text-status-failed" />
      );
  }
}
