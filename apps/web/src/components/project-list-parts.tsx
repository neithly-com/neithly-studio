import { Link } from "@tanstack/react-router";
import { CircleAlert, CircleCheck, CircleHelp, CodeXml, List, Settings2 } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { Environment, Project } from "#src/api/generated/api.schemas";
import { OutageIcon, useDeploying } from "#src/components/environment-outage";
import { isUnasked, summaryOf } from "#src/components/environment-state";
import { ProjectMark } from "#src/components/place-mark";
import { QuickLink } from "#src/components/project-card";
import { useEnvironmentHealth } from "#src/components/sidebar-place";
import { Spinner } from "#src/components/ui/busy";
import { CutText } from "#src/components/ui/cut-text";
import { textLink } from "#src/components/ui/text-link";
import { Tooltip } from "#src/components/ui/tooltip";
import { defaultEnvironmentOf, outageOf } from "#src/lib/environment";
import {
  overviewLink,
  placeOf,
  projectEditorLink,
  projectLink,
  projectSettingsLink,
  runsLink,
} from "#src/lib/links";
import { accentOf } from "#src/lib/ui/appearance";
import { useInView } from "#src/lib/ui/in-view";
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
export function columnsOf(projects: Project[]) {
  const columns = new Map<string, Environment>();
  for (const environment of projects.flatMap(deployedOf)) {
    if (!columns.has(environment.slug)) {
      columns.set(environment.slug, environment);
    }
  }
  return [...columns.values()];
}

/**
 * What names a project, in the table and in its rows of a narrow page: its mark, its name (cut, whole
 * in its title), its tags and what it is for. The tags stand on one line of 22 px: one that does not
 * fit is hidden whole, never cut in two, and all of them are in the title of the list.
 */
export function ProjectName({ project }: { project: Project }) {
  const { t } = useTranslation("projects");
  return (
    <div className="flex min-w-0 items-center gap-2.5">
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
            <CutText
              as="ul"
              title={project.tags.join(", ")}
              aria-label={t("card.tags", { name: project.name })}
              className="flex h-5.5 min-w-0 flex-wrap gap-x-1.5 gap-y-1 overflow-hidden"
            >
              {project.tags.map((tag) => (
                <li
                  key={tag}
                  className="max-w-full truncate rounded-md border border-primary/25 bg-primary/10 px-1.5 text-xs leading-5 font-medium"
                >
                  {tag}
                </li>
              ))}
            </CutText>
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
  );
}

/** The three shortcuts of a project: its editor, the runs of its default environment, its settings. */
export function Shortcuts({ project }: { project: Project }) {
  const { t } = useTranslation(["projects", "common"]);
  const dev = defaultEnvironmentOf(project);
  return (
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
  );
}

export function Dot({ environment }: { environment: Environment }) {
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
export function Nothing({ label }: { label: string }) {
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
 * The cell of a project under an environment: its state, or a dash when it does not deploy it.
 * `named` shows the name of the environment in the cell, where no column names it.
 */
export function EnvironmentCell({
  project,
  column,
  named,
}: {
  project: Project;
  column: Environment;
  named: boolean;
}) {
  const { t } = useTranslation("projects");
  const environment = project.environments.find((item) => item.slug === column.slug);
  return environment ? (
    <StateLink project={project} environment={environment} named={named} />
  ) : (
    <Nothing label={t("list.none", { name: column.name })} />
  );
}

/**
 * The state of an environment in its cell, a link to its dashboard: an icon and a word, a dash
 * when nothing is deployed, its whole sentence in its tooltip and for a screen reader. The icons
 * keep their 16 px (`shrink-0`): a narrow cell cuts the word, never the icon.
 */
function StateLink({
  project,
  environment,
  named,
}: {
  project: Project;
  environment: Environment;
  named: boolean;
}) {
  const { t } = useTranslation(["projects", "common"]);
  const ids = placeOf(project, environment);
  // Only a row on screen reads its state: a list of 200 projects made 800 reads at its opening.
  const [watch, inView] = useInView<HTMLAnchorElement>();
  const health = useEnvironmentHealth(ids, inView);
  const deploying = useDeploying(
    project.id,
    environment,
    !health.isError && outageOf(health.data, false) !== undefined,
    inView,
  );
  const summary = summaryOf(health.data, health.isError, deploying);
  // Not asked yet (off screen): the name alone, with the room of an icon, and nothing said of a check.
  const unasked = isUnasked(health);
  const label = unasked
    ? environment.name
    : t("common:labelled", { label: environment.name, text: summary.text });
  let shown: ReactNode;
  if (unasked) {
    shown = <span aria-hidden className="size-4 shrink-0" />;
  } else if (summary.kind === "up") {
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
        <Spinner className="size-4 shrink-0 text-muted-foreground" />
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
        ref={watch}
        className="inline-flex min-h-6 max-w-full min-w-0 items-center gap-1.5 rounded-md outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
      >
        {/* A column names it in the table; in a narrow row the cell does. */}
        <span
          className={cn(
            "flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground",
            !named && "sr-only",
          )}
        >
          <Dot environment={environment} />
          {environment.name}
        </span>
        {shown}
        {!unasked && (
          <span className="sr-only">{t("common:afterLabel", { text: summary.text })}</span>
        )}
      </Link>
    </Tooltip>
  );
}
