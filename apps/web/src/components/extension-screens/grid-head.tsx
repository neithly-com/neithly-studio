import { useTranslation } from "react-i18next";

import {
  ACTIONS_WIDTH,
  COLUMN_WIDTH,
  USED_BY_WIDTH,
  LEADING_WIDTH,
} from "#src/components/extension-screens/grid-size";
import type { RowFields } from "#src/components/extension-screens/row-fields";
import type { TableComponent, useTableData } from "#src/components/extension-screens/table-data";
import { HeadCell } from "#src/components/table/cells";
import { cn } from "#src/lib/utils";

/** A title is 3.5 rem high, its text at the foot (sheet 1 of the common table): room for two lines. */
const TALL = "h-14";

type LeadingFields = NonNullable<NonNullable<RowFields["rule"]>["fields"]>;

/** The header row of the grid of fields: the title, the fields beside it, the columns, what ends the row. */
export function GridHead({
  component,
  leading,
  say,
  columns,
  window,
  before,
  after,
  actions,
  windowed,
}: {
  component: TableComponent;
  leading: LeadingFields;
  say: ReturnType<typeof useTableData>["say"];
  columns: ReturnType<typeof useTableData>["columns"];
  /** The indexes of the columns drawn, and the space of those out of view before and after them. */
  window: readonly number[];
  before: number;
  after: number;
  actions: boolean;
  /** Drawn by window: each cell says its place, as a reader cannot count what is not drawn. */
  windowed: boolean;
}) {
  const { t } = useTranslation("screens");
  const place = (at: number) => (windowed ? at : undefined);
  const usedAt = 2 + leading.length + columns.length;
  return (
    <thead>
      <tr aria-rowindex={windowed ? 1 : undefined}>
        <HeadCell frozen className={TALL} aria-colindex={place(1)}>
          {component.rowTitle ? say(component.rowTitle) : null}
        </HeadCell>
        {leading.map((field, at) => (
          <HeadCell
            key={field.path}
            width={LEADING_WIDTH}
            className={TALL}
            aria-colindex={place(2 + at)}
          >
            {say(field.label)}
          </HeadCell>
        ))}
        {before > 0 && <th style={{ width: before }} aria-hidden />}
        {window.map((at) => {
          const column = columns[at];
          return column ? (
            <HeadCell
              key={`${column.where.extension}/${column.key}`}
              width={COLUMN_WIDTH}
              title={column.title}
              aria-colindex={place(2 + leading.length + at)}
              className={cn(TALL, column.startsGroup && "border-l")}
            >
              <span>{column.title}</span>
              {[column.badge, ...(column.badges ?? [])]
                .flatMap((badge) => (badge ? [badge] : []))
                .map((badge) => (
                  <span key={badge} className="ml-1.5 rounded-md border px-1.5 text-xs">
                    {badge}
                  </span>
                ))}
            </HeadCell>
          ) : null;
        })}
        {after > 0 && <th style={{ width: after }} aria-hidden />}
        {component.usedBy && (
          <HeadCell
            width={USED_BY_WIDTH}
            className={cn(TALL, "border-l")}
            aria-colindex={place(usedAt)}
          >
            {say(component.usedBy.title)}
          </HeadCell>
        )}
        {actions && (
          <HeadCell
            width={ACTIONS_WIDTH}
            className={TALL}
            aria-colindex={place(usedAt + (component.usedBy ? 1 : 0))}
          >
            <span className="sr-only">{t("row.actions")}</span>
          </HeadCell>
        )}
      </tr>
    </thead>
  );
}
