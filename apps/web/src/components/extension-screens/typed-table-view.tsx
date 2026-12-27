import { type ExtensionScreenComponent, sayIn } from "@repo/schemas";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { useListProjects } from "#src/api/generated/api";
import type { Where } from "#src/components/extension-screens/document-field";
import { useTypedTable } from "#src/components/extension-screens/typed-tables";

type Typed = Extract<ExtensionScreenComponent, { type: "typed-table" }>;

/**
 * The table the project marked with a type of the extension, and the column that answers each need
 * asked of it, read only: the person changes them where the type is set, on the page of the tables.
 */
export function TypedTableView({ component, where }: { component: Typed; where: Where }) {
  const { t, i18n } = useTranslation("screens");
  const typed = useTypedTable(where, component.tableType, component.extension);
  const projects = useListProjects();
  const project = projects.data?.projects.find(
    (one) => one.id === where.projectId || one.slug === where.projectId,
  );
  const dev = project?.environments.find((environment) => environment.slug === "dev");
  const label = sayIn(i18n.language, component.label, where.messages);
  if (typed.failed) {
    return (
      <div className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground">{t("typedTable.failed")}</span>
      </div>
    );
  }
  if (!typed.read) return null;
  const { table } = typed;
  // The Database page reads Dev: a link to it is offered only when Dev is known.
  const link = (name: string) =>
    project && dev ? (
      <Link
        to="/projects/$project/environments/$environment/database"
        params={{ project: project.slug, environment: dev.slug }}
        search={{ table: name }}
        className="font-mono underline underline-offset-2"
      >
        {name}
      </Link>
    ) : (
      <span className="font-mono">{name}</span>
    );
  return (
    <div className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{label}</span>
      {table === undefined ? (
        <span className="text-muted-foreground">{t("typedTable.none")}</span>
      ) : (
        <ul className="flex flex-col gap-0.5">
          <li>{link(table.table)}</li>
          {component.needs.map((need) => {
            const column = table.columns[typed.owner]?.[need];
            return (
              <li key={need} className="flex gap-1.5">
                <span className="text-muted-foreground">{typed.labels.get(need) ?? need}</span>
                {column === undefined ? (
                  <span className="text-muted-foreground">{t("typedTable.noColumn")}</span>
                ) : (
                  <span className="font-mono">{column}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
