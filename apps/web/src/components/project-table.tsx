import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Environment, Project } from "#src/api/generated/api.schemas";
import { LastOpened } from "#src/components/last-opened";
import { NarrowProjectList } from "#src/components/project-list-narrow";
import {
  columnsOf,
  Dot,
  EnvironmentCell,
  Nothing,
  ProjectName,
  type ProjectSection,
  Shortcuts,
} from "#src/components/project-list-parts";
import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { CutText } from "#src/components/ui/cut-text";
import { formatCount } from "#src/lib/format";

export type { ProjectSection } from "#src/components/project-list-parts";

/** The table from 64rem of the page; below, the list wraps into the cards. */
const WIDE_REM = 64;
const PROJECT = "20rem";
const ENVIRONMENT = 8;
const OPENED = 8.5;
const SHORTCUTS = 6;

/** Whether the element is at least 64rem wide: the width of the page, as `@5xl/page` reads it. */
function useWide() {
  const element = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const node = element.current;
    if (!node) return undefined;
    const measure = () => {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      setWide(node.clientWidth >= WIDE_REM * rem);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { element, wide };
}

/**
 * The list view of the home page: one table, a column per environment so that states line up, a
 * row per project, and a row per group. From 64rem of the page it is a table of the common base
 * (`TableFrame`): the project stays in view, each environment is 8 rem at least, and the frame
 * scrolls sideways, never the page. Below, each row wraps into a card (`NarrowProjectList`).
 */
export function ProjectTable({
  all,
  sections,
}: {
  /** Every project, filtered out or not: a search does not move the columns. */
  all: Project[];
  sections: ProjectSection[];
}) {
  const { element, wide } = useWide();
  const columns = columnsOf(all);
  return (
    <div ref={element} className="min-w-0">
      {wide ? (
        <WideTable columns={columns} sections={sections} />
      ) : (
        <NarrowProjectList columns={columns} sections={sections} />
      )}
    </div>
  );
}

function WideTable({ columns, sections }: { columns: Environment[]; sections: ProjectSection[] }) {
  const { t } = useTranslation(["projects", "common"]);
  const span = columns.length + 3;
  return (
    <TableFrame
      label={t("common:nav.projects")}
      room="content"
      firstWidth={PROJECT}
      minWidth={`calc(${PROJECT} + ${columns.length * ENVIRONMENT + OPENED + SHORTCUTS}rem)`}
    >
      <thead>
        <tr>
          <HeadCell frozen className="text-xs font-medium">
            {t("list.project")}
          </HeadCell>
          {columns.map((environment) => (
            <HeadCell
              key={environment.slug}
              width={`${ENVIRONMENT}rem`}
              className="text-xs font-medium"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <Dot environment={environment} />
                <CutText className="truncate" title={environment.name}>
                  {environment.name}
                </CutText>
              </span>
            </HeadCell>
          ))}
          <HeadCell width={`${OPENED}rem`} className="text-xs font-medium">
            {t("list.opened")}
          </HeadCell>
          <HeadCell width={`${SHORTCUTS}rem`} className="text-xs font-medium">
            <span className="sr-only">{t("list.actions")}</span>
          </HeadCell>
        </tr>
      </thead>
      {sections.map((section) => (
        <tbody key={section.name ?? ""}>
          {section.name !== undefined && (
            <tr>
              <th
                scope="rowgroup"
                colSpan={span}
                className="border-b bg-muted px-0 py-1.5 text-left font-normal"
              >
                {/* Its title stays at the left while the columns scroll under it. */}
                <h2 className="sticky left-3 flex w-fit items-baseline gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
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
              </th>
            </tr>
          )}
          {section.projects.map((project) => (
            <tr key={project.id} className="h-13">
              <RowHead className="py-2">
                <ProjectName project={project} />
              </RowHead>
              {columns.map((column) => (
                <Cell key={column.slug} className="relative text-sm">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <EnvironmentCell project={project} column={column} named={false} />
                  </div>
                </Cell>
              ))}
              <Cell className="relative text-sm text-muted-foreground">
                {project.lastOpened ? (
                  <LastOpened opened={project.lastOpened} place="list" />
                ) : (
                  <Nothing label={t("card.neverOpened")} />
                )}
              </Cell>
              <Cell className="relative px-1">
                <div className="flex justify-end">
                  <Shortcuts project={project} />
                </div>
              </Cell>
            </tr>
          ))}
        </tbody>
      ))}
    </TableFrame>
  );
}
