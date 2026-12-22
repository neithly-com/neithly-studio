import { Link } from "@tanstack/react-router";
import {
  CircleAlert,
  CircleCheck,
  CircleHelp,
  CodeXml,
  List,
  LoaderCircle,
  Settings2,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { Environment, Project } from "#src/api/generated/api.schemas";
import { OutageIcon, useDeploying } from "#src/components/environment-outage";
import { summaryOf } from "#src/components/environment-state";
import { ProjectMark } from "#src/components/place-mark";
import { QuickLink } from "#src/components/project-card";
import { useEnvironmentHealth } from "#src/components/sidebar-place";
import { Time } from "#src/components/time";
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
import { usePreference } from "#src/lib/preferences";
import { useNow } from "#src/lib/time";
import { accentOf } from "#src/lib/ui/appearance";
import { cn } from "#src/lib/utils";

/** The projects under one heading; `name` is `null` for those of no group, absent with no group. */
export interface ProjectSection {
  name: string | null | undefined;
  projects: Project[];
}

/** Those a project deploys: Local is each person's own. */
const deployedOf = (project: Project) =>
  project.environments.filter((environment) => environment.slug !== "local");

/**
 * The columns: each environment the projects deploy, by identifier, as the first project that has
 * it names and colours it. A project has the ones it was made with (Dev, Staging, Production).
 */
function columnsOf(projects: Project[]) {
  const columns = new Map<string, Environment>();
  for (const environment of projects.flatMap(deployedOf)) {
    if (!columns.has(environment.slug)) {
      columns.set(environment.slug, environment);
    }
  }
  return [...columns.values()];
}

/** One line from 64rem of the page; below, the name then each environment with its name. */
const ROW =
  "flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 px-4 @5xl/page:grid @5xl/page:grid-cols-[minmax(0,1fr)_repeat(var(--columns),minmax(0,8rem))_8.5rem_6rem]";

/**
 * The list view of the home page: one table, a column per environment so that states line up, a
 * row per project, and a row per group. Its roles are written out: its layout is not that of an
 * HTML table, which a phone could not wrap.
 */
export function ProjectTable({
  all,
  sections,
}: {
  /** Every project, filtered out or not: a search does not move the columns. */
  all: Project[];
  sections: ProjectSection[];
}) {
  const { t } = useTranslation(["projects", "common"]);
  const columns = columnsOf(all);
  return (
    <div
      role="table"
      aria-label={t("common:nav.projects")}
      className="min-w-0 overflow-hidden rounded-xl border bg-card"
      style={{ "--columns": columns.length } as CSSProperties}
    >
      {/* Read on a phone too, where each cell shows its own name instead. */}
      <div role="rowgroup" className="sr-only @5xl/page:not-sr-only">
        <div
          role="row"
          className={cn(ROW, "h-9 border-b text-xs font-medium text-muted-foreground")}
        >
          <span role="columnheader">{t("list.project")}</span>
          {columns.map((environment) => (
            <span
              role="columnheader"
              key={environment.slug}
              className="flex min-w-0 items-center gap-1.5"
            >
              <Dot environment={environment} />
              <CutText className="truncate" title={environment.name}>
                {environment.name}
              </CutText>
            </span>
          ))}
          <span role="columnheader">{t("list.opened")}</span>
          <span role="columnheader" className="sr-only">
            {t("list.actions")}
          </span>
        </div>
      </div>
      {sections.map((section) => (
        <div role="rowgroup" key={section.name ?? ""} className="border-b last:border-b-0">
          {section.name !== undefined && (
            <div role="row" className="border-b bg-muted/40 px-4 py-1.5">
              <div role="rowheader">
                <h2 className="flex items-baseline gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {section.name ?? t("common:noGroup")}
                  <span className="font-mono font-medium tracking-normal">
                    <span className="sr-only">, </span>
                    {formatCount(section.projects.length)}
                    <span className="sr-only">
                      {" "}
                      {t("home.projectsCounted", { count: section.projects.length })}
                    </span>
                  </span>
                </h2>
              </div>
            </div>
          )}
          <div role="presentation" className="divide-y">
            {section.projects.map((project) => (
              <Row key={project.id} project={project} columns={columns} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Row({ project, columns }: { project: Project; columns: Environment[] }) {
  const { t } = useTranslation(["projects", "common"]);
  const opened = usePreference((preferences) => preferences.opened[project.id]);
  const dev = defaultEnvironmentOf(project);
  return (
    <div role="row" className={cn(ROW, "min-h-13 py-2")}>
      <div role="rowheader" className="flex min-w-0 basis-full items-center gap-2.5">
        <ProjectMark project={project} className="size-8 shrink-0 rounded-lg text-sm" />
        <div className="flex min-w-0 flex-col">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              {...projectLink(project.slug)}
              className={cn(
                textLink,
                "inline-flex min-h-6 min-w-0 items-center font-semibold hover:underline pointer-coarse:min-h-11",
              )}
            >
              <CutText className="truncate" title={project.name}>
                {project.name}
              </CutText>
            </Link>
            {project.tags.length > 0 && (
              <ul
                aria-label={t("card.tags", { name: project.name })}
                className="flex min-w-0 gap-1.5 overflow-hidden"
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
          </div>
          {project.description !== "" && (
            <CutText
              as="p"
              className="truncate text-xs text-muted-foreground"
              title={project.description}
            >
              {project.description}
            </CutText>
          )}
        </div>
      </div>
      {columns.map((column) => {
        const environment = project.environments.find((item) => item.slug === column.slug);
        return (
          <div
            role="cell"
            key={column.slug}
            className={cn(
              "flex min-w-0 items-center gap-1.5 text-sm",
              // Wrapped, an environment the project lacks takes no place.
              !environment && "@max-5xl/page:hidden",
            )}
          >
            {environment ? (
              <StateLink project={project} environment={environment} />
            ) : (
              <Nothing label={t("list.none", { name: column.name })} />
            )}
          </div>
        );
      })}
      <div role="cell" className="min-w-0 text-sm text-muted-foreground">
        {opened ? (
          <LastOpened at={opened} /> // On a phone, a dash alone says nothing.
        ) : (
          <span className="@max-5xl/page:sr-only">
            <Nothing label={t("card.neverOpened")} />
          </span>
        )}
      </div>
      <div role="cell" className="ml-auto flex justify-end">
        <div role="group" aria-label={t("card.links", { name: project.name })} className="flex">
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
  );
}

function Dot({ environment }: { environment: Environment }) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2 shrink-0 rounded-full",
        accentOf(environment)?.swatch ?? "bg-muted-foreground",
      )}
    />
  );
}

/** A dash to the eye, its sentence to a screen reader. */
function Nothing({ label }: { label: string }) {
  return (
    <>
      <span aria-hidden className="text-muted-foreground/60">
        —
      </span>
      <span className="sr-only">{label}</span>
    </>
  );
}

/**
 * The state of an environment in its cell, a link to its dashboard: an icon and a word, a dash
 * when nothing is deployed, its whole sentence in its tooltip and for a screen reader.
 */
function StateLink({ project, environment }: { project: Project; environment: Environment }) {
  const { t } = useTranslation(["projects", "common"]);
  const ids = placeOf(project, environment);
  const health = useEnvironmentHealth(ids);
  const deploying = useDeploying(
    project.id,
    environment,
    !health.isError && outageOf(health.data, false) !== undefined,
  );
  const summary = summaryOf(health.data, health.isError, deploying);
  const label = t("common:labelled", { label: environment.name, text: summary.text });
  let shown: ReactNode;
  if (summary.kind === "up") {
    shown =
      summary.failed > 0 ? (
        <>
          <CircleAlert aria-hidden className="size-4 shrink-0 text-status-failed" />
          <span className="truncate">{t("list.failures", { count: summary.failed })}</span>
        </>
      ) : (
        <>
          <CircleCheck aria-hidden className="size-4 shrink-0 text-status-completed" />
          <span className="truncate">{t("list.up")}</span>
        </>
      );
  } else if (summary.kind === "checking") {
    shown = (
      <>
        <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin text-muted-foreground" />
        <span className="truncate text-muted-foreground">{summary.short}</span>
      </>
    );
  } else {
    const Fallback = summary.kind === "unverified" ? CircleHelp : CircleAlert;
    shown = (
      <>
        {summary.outage ? (
          <OutageIcon kind={summary.outage} className="size-4 shrink-0" />
        ) : (
          <Fallback aria-hidden className="size-4 shrink-0 text-status-failed" />
        )}
        <span className="truncate">{summary.short}</span>
      </>
    );
  }
  return (
    <Tooltip content={label}>
      <Link
        {...overviewLink(ids)}
        className="inline-flex min-h-6 max-w-full items-center gap-1.5 rounded-md outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
      >
        {/* Its column names it from 64rem; below, the cell does. */}
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground @5xl/page:sr-only">
          <Dot environment={environment} />
          {environment.name}
        </span>
        {shown}
        <span className="sr-only">{t("common:afterLabel", { text: summary.text })}</span>
      </Link>
    </Tooltip>
  );
}

/** When the project was last opened here, under a column that already says « Ouvert ». */
function LastOpened({ at }: { at: string }) {
  const { t } = useTranslation("projects");
  const dates = usePreference((preferences) => preferences.dates);
  const now = useNow();
  // The clock of the page may still be a few seconds behind: « dans 3 secondes ».
  return dates === "relative" && now - Date.parse(at) < 60_000 ? (
    t("list.justNow")
  ) : (
    <Time value={at} />
  );
}
