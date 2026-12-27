import { type ExtensionScreenComponent, sayIn } from "@repo/schemas";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { useListProjects } from "#src/api/generated/api";
import type { Where } from "#src/components/extension-screens/document-field";
import { useTypedTable } from "#src/components/extension-screens/typed-tables";
import { SettingsList, SettingsRow } from "#src/components/extensions/settings-rows";
import { TypeTag } from "#src/components/table-types/type-tag";
import { cn } from "#src/lib/utils";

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
  // The framed rows of the settings form of an extension: label left, value right.
  const row = "flex items-center justify-between gap-6 text-sm";
  const quiet = "text-right text-muted-foreground";
  if (typed.failed) {
    return (
      <SettingsList framed>
        <SettingsRow framed className={row}>
          <span>{label}</span>
          <span className={quiet}>{t("typedTable.failed")}</span>
        </SettingsRow>
      </SettingsList>
    );
  }
  if (!typed.read) return null;
  const { table } = typed;
  // The Database page reads Dev: a link to it is offered only when Dev is known.
  const database = project && dev ? { project: project.slug, environment: dev.slug } : undefined;
  const linkClass = "underline underline-offset-2";
  return (
    <SettingsList framed>
      <SettingsRow framed className={row}>
        <span>{label}</span>
        {table === undefined ? (
          <span className={quiet}>{t("typedTable.none")}</span>
        ) : (
          <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
            {database ? (
              <Link
                to="/projects/$project/environments/$environment/database"
                params={database}
                search={{ table: table.table }}
                className={cn("font-mono", linkClass)}
              >
                {table.table}
              </Link>
            ) : (
              <span className="font-mono">{table.table}</span>
            )}
            {typed.type && <TypeTag type={typed.type} />}
            {database && (
              <Link
                to="/projects/$project/environments/$environment/database"
                params={database}
                className={cn("text-muted-foreground", linkClass)}
              >
                {t("typedTable.allTables")}
              </Link>
            )}
          </span>
        )}
      </SettingsRow>
      {table !== undefined &&
        component.needs.map((need) => {
          const column = table.columns[typed.owner]?.[need];
          return (
            <SettingsRow key={need} framed className={row}>
              <span>{typed.labels.get(need) ?? need}</span>
              {column === undefined ? (
                <span className={quiet}>{t("typedTable.noColumn")}</span>
              ) : (
                <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                  <span className="font-mono">{column}</span>
                  {database && (
                    <Link
                      to="/projects/$project/environments/$environment/database"
                      params={database}
                      search={{ table: table.table }}
                      className={cn("text-muted-foreground", linkClass)}
                    >
                      {t("typedTable.editColumn")}
                    </Link>
                  )}
                </span>
              )}
            </SettingsRow>
          );
        })}
    </SettingsList>
  );
}
