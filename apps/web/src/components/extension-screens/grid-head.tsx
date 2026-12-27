import { useTranslation } from "react-i18next";

import {
  ACTIONS_WIDTH,
  COLUMN_WIDTH,
  USED_BY_WIDTH,
  LEADING_WIDTH,
} from "#src/components/extension-screens/grid-size";
import type { RowFields } from "#src/components/extension-screens/row-fields";
import type { TableComponent, useTableData } from "#src/components/extension-screens/table-data";
import { cn } from "#src/lib/utils";

type LeadingFields = NonNullable<NonNullable<RowFields["rule"]>["fields"]>;

/** The header row of the grid of fields: the title, the fields beside it, the columns, what ends the row. */
export function GridHead({
  component,
  first,
  leading,
  say,
  columns,
  window,
  before,
  after,
  actions,
  virtual,
}: {
  component: TableComponent;
  /** The width of the first column in the windowed grid. */
  first: number;
  leading: LeadingFields;
  say: ReturnType<typeof useTableData>["say"];
  columns: ReturnType<typeof useTableData>["columns"];
  /** The indexes of the columns drawn, and the space of those out of view before and after them. */
  window: readonly number[];
  before: number;
  after: number;
  actions: boolean;
  virtual: boolean;
}) {
  const { t } = useTranslation("screens");
  return (
    <thead>
      <tr className={cn("text-left text-muted-foreground", !virtual && "border-b")}>
        <th
          className={cn(
            "px-3 py-2 font-normal",
            virtual && "sticky top-0 left-0 z-30 bg-background",
          )}
          style={virtual ? { width: first } : undefined}
        >
          {component.rowTitle ? say(component.rowTitle) : null}
        </th>
        {leading.map((field) => (
          <th
            key={field.path}
            className={cn("px-3 py-2 font-normal", !virtual && "min-w-36")}
            style={virtual ? { width: LEADING_WIDTH } : undefined}
          >
            {say(field.label)}
          </th>
        ))}
        {before > 0 && <th style={{ width: before }} aria-hidden />}
        {window.map((at) => {
          const column = columns[at];
          return column ? (
            <th
              key={`${column.where.extension}/${column.key}`}
              style={virtual ? { width: COLUMN_WIDTH } : undefined}
              className={cn(
                "px-3 py-2 font-normal",
                !virtual && "min-w-32",
                virtual && "sticky top-0 z-20 bg-background",
                column.startsGroup && "border-l",
              )}
            >
              <span>{column.title}</span>
              {[column.badge, ...(column.badges ?? [])]
                .flatMap((badge) => (badge ? [badge] : []))
                .map((badge) => (
                  <span key={badge} className="ml-1.5 rounded-md border px-1.5 text-xs">
                    {badge}
                  </span>
                ))}
            </th>
          ) : null;
        })}
        {after > 0 && <th style={{ width: after }} aria-hidden />}
        {component.usedBy && (
          <th
            className="border-l px-3 py-2 font-normal"
            style={virtual ? { width: USED_BY_WIDTH } : undefined}
          >
            {say(component.usedBy.title)}
          </th>
        )}
        {actions && (
          // Relative: the hidden label, absolute alone, made the page scroll sideways.
          <th className="relative px-3 py-2" style={virtual ? { width: ACTIONS_WIDTH } : undefined}>
            <span className="sr-only">{t("row.actions")}</span>
          </th>
        )}
      </tr>
    </thead>
  );
}
