import { useTranslation } from "react-i18next";

import type { Environment, Project } from "#src/api/generated/api.schemas";
import { LastOpened } from "#src/components/last-opened";
import {
  EnvironmentCell,
  Nothing,
  ProjectName,
  type ProjectSection,
  Shortcuts,
} from "#src/components/project-list-parts";
import { formatCount } from "#src/lib/format";
import { cn } from "#src/lib/utils";

/**
 * The list of a page under 64rem: the cards the owner kept. Each project wraps, its name then each
 * environment it deploys with its own name, and the whole stays in the page (nothing scrolls).
 */
export function NarrowProjectList({
  columns,
  sections,
}: {
  columns: Environment[];
  sections: ProjectSection[];
}) {
  const { t } = useTranslation(["projects", "common"]);
  return (
    <div
      role="table"
      aria-label={t("common:nav.projects")}
      className="min-w-0 overflow-hidden rounded-xl border bg-card"
    >
      {/* Read on a phone too, where each cell shows its own name instead. */}
      <div role="rowgroup" className="sr-only">
        <div role="row">
          <span role="columnheader">{t("list.project")}</span>
          {columns.map((environment) => (
            <span role="columnheader" key={environment.slug}>
              {environment.name}
            </span>
          ))}
          <span role="columnheader">{t("list.opened")}</span>
          <span role="columnheader">{t("list.actions")}</span>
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
  const { t } = useTranslation("projects");
  return (
    <div
      role="row"
      className="flex min-h-13 min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2"
    >
      <div role="rowheader" className="min-w-0 basis-full">
        <ProjectName project={project} />
      </div>
      {columns.map((column) => {
        const has = project.environments.some((item) => item.slug === column.slug);
        return (
          // A dash of an environment the project lacks takes no place when wrapped.
          <div
            role="cell"
            key={column.slug}
            className={cn("flex min-w-0 items-center gap-1.5 text-sm", !has && "hidden")}
          >
            <EnvironmentCell project={project} column={column} named />
          </div>
        );
      })}
      <div role="cell" className="min-w-0 text-sm text-muted-foreground">
        {project.lastOpened ? (
          <LastOpened opened={project.lastOpened} place="list" />
        ) : (
          // On a phone, a dash alone says nothing.
          <span className="sr-only">
            <Nothing label={t("card.neverOpened")} />
          </span>
        )}
      </div>
      <div role="cell" className="ml-auto flex justify-end">
        <Shortcuts project={project} />
      </div>
    </div>
  );
}
