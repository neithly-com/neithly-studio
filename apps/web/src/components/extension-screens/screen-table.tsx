import { useVirtualizer } from "@tanstack/react-virtual";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  DocumentField,
  MARKS,
  MARK_COLORS,
  RowExtension,
  type Where,
} from "#src/components/extension-screens/document-field";
import { useFrameRoom } from "#src/components/extension-screens/frame-room";
import { HeatGrid } from "#src/components/extension-screens/heat-grid";
import { type TableComponent, useTableData } from "#src/components/extension-screens/table-data";
import { SearchField } from "#src/components/list-head";
import { UsedBy, UsedByLegend } from "#src/components/permission-uses/used-by";
import { cn } from "#src/lib/utils";

/** A key that may stand in a path of a document: letters, digits, `_` and `-`. */
const SAFE_KEY = /^[A-Za-z0-9_-]+$/;

/** A grid of at least this many cells (rows times columns) is drawn by window. */
const VIRTUAL_FROM = 400;
const ROW_HEIGHT = 64;
const COLUMN_WIDTH = 240;
const FIRST_COLUMN = 176;

/**
 * A grid of fields, one cell per row and column (ADR 0090). Rows come from the tables of the
 * project or from an array of a document; columns are written in the screen, made one per element
 * of an array, or brought by other extensions through a slot: each cell reads and writes the data
 * of the extension that brought its column. With `heat`, a heat map (`HeatGrid`).
 */
export function TableView({ component, where }: { component: TableComponent; where: Where }) {
  const { t } = useTranslation("screens");
  const [search, setSearch] = useState("");
  const data = useTableData(component, where, search);
  return (
    <div className="flex flex-col gap-2">
      {[...new Set(data.unshared)].map((extension) => (
        <div
          key={extension}
          role="note"
          className="rounded-md border px-3 py-2 text-sm text-muted-foreground"
        >
          {t("table.notShared", { extension })}
        </div>
      ))}
      {component.search && (
        <div className="flex w-64">
          <SearchField label={t("table.search")} value={search} onChange={setSearch} />
        </div>
      )}
      {component.heat ? (
        <HeatGrid component={component} heat={component.heat} where={where} data={data} />
      ) : (
        <FieldGrid component={component} data={data} />
      )}
      {component.usedBy && <UsedByLegend />}
      {(component.legend || data.marks.length > 0) && (
        <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground">
          {(component.legend ?? []).map((each, at) => (
            // eslint-disable-next-line react/no-array-index-key
            <li key={at}>{data.say(each.text)}</li>
          ))}
          {data.marks.map(([mark, label]) => (
            <li key={mark} className="flex items-center gap-1.5">
              <span aria-hidden className={cn("size-1.5", MARK_COLORS[mark], MARKS[mark])} />
              {label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The grid of fields. A big one draws only the rows and columns in view: each icon is a menu, a
 * tooltip and a few readers of its documents, so thousands of them took minutes to show (#2073).
 * It then scrolls inside its frame, with the row names and column names kept in view.
 */
function FieldGrid({
  component,
  data,
}: {
  component: TableComponent;
  data: ReturnType<typeof useTableData>;
}) {
  const { say, rows, columns } = data;
  const virtual = rows.length * columns.length >= VIRTUAL_FROM;
  const { frame, style } = useFrameRoom(virtual);
  // oxlint-disable-next-line react/incompatible-library -- TanStack Virtual hands out functions by design; this component re-renders with the list it measures.
  const rowsInView = useVirtualizer({
    count: virtual ? rows.length : 0,
    getScrollElement: () => frame.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 6,
  });
  // oxlint-disable-next-line react/incompatible-library -- TanStack Virtual hands out functions by design; this component re-renders with the list it measures.
  const columnsInView = useVirtualizer({
    horizontal: true,
    count: virtual ? columns.length : 0,
    getScrollElement: () => frame.current,
    estimateSize: () => COLUMN_WIDTH,
    overscan: 2,
  });
  const rowItems = rowsInView.getVirtualItems();
  const columnItems = columnsInView.getVirtualItems();
  const rowWindow = virtual ? rowItems.map((item) => item.index) : rows.map((_, index) => index);
  const columnWindow = virtual
    ? columnItems.map((item) => item.index)
    : columns.map((_, index) => index);
  // What the rows and columns out of view would take, kept as empty space so the bars stay true.
  const rowAbove = virtual ? (rowItems[0]?.start ?? 0) : 0;
  const rowBelow = virtual ? rowsInView.getTotalSize() - (rowItems.at(-1)?.end ?? 0) : 0;
  const columnBefore = virtual ? (columnItems[0]?.start ?? 0) : 0;
  const columnAfter = virtual ? columnsInView.getTotalSize() - (columnItems.at(-1)?.end ?? 0) : 0;
  return (
    <div
      ref={frame}
      style={style}
      className={cn("rounded-md border", virtual ? "overflow-auto" : "overflow-x-auto")}
    >
      <table
        style={
          virtual
            ? {
                width:
                  FIRST_COLUMN +
                  columnsInView.getTotalSize() +
                  (component.usedBy ? COLUMN_WIDTH : 0),
              }
            : undefined
        }
        className={cn(
          "text-sm",
          virtual ? "table-fixed border-separate border-spacing-0" : "w-full border-collapse",
        )}
      >
        <thead>
          <tr className={cn("text-muted-foreground", !virtual && "border-b text-left")}>
            <th
              className={cn(
                "px-3 py-2 font-normal",
                virtual && "sticky top-0 left-0 z-30 bg-background",
              )}
              style={virtual ? { width: FIRST_COLUMN } : undefined}
            >
              {component.rowTitle ? say(component.rowTitle) : null}
            </th>
            {columnBefore > 0 && <th style={{ width: columnBefore }} aria-hidden />}
            {columnWindow.map((at) => {
              const column = columns[at];
              return column ? (
                <th
                  key={`${column.where.extension}/${column.key}`}
                  style={virtual ? { width: COLUMN_WIDTH } : undefined}
                  className={cn(
                    "px-3 py-2 font-normal",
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
            {columnAfter > 0 && <th style={{ width: columnAfter }} aria-hidden />}
            {component.usedBy && (
              <th
                className="border-l px-3 py-2 font-normal"
                style={virtual ? { width: COLUMN_WIDTH } : undefined}
              >
                {say(component.usedBy.title)}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rowAbove > 0 && (
            <tr aria-hidden style={{ height: rowAbove }}>
              <td />
            </tr>
          )}
          {rowWindow.map((index) => {
            const row = rows[index];
            return row ? (
              <tr
                key={row.key}
                data-index={index}
                ref={virtual ? rowsInView.measureElement : undefined}
                className={cn(!virtual && "border-b last:border-b-0")}
              >
                <th
                  scope="row"
                  className={cn(
                    "px-3 py-2 text-left font-mono font-normal",
                    virtual && "sticky left-0 z-10 border-b bg-background",
                  )}
                >
                  {row.title}
                  {row.subtitle && (
                    <span className="block font-sans text-xs text-muted-foreground">
                      {row.subtitle}
                    </span>
                  )}
                </th>
                {columnBefore > 0 && <td aria-hidden />}
                {columnWindow.map((at) => {
                  const column = columns[at];
                  return column ? (
                    <td
                      key={`${column.where.extension}/${column.key}`}
                      className={cn(
                        "px-3 py-2",
                        column.startsGroup && "border-l",
                        virtual && "border-b",
                      )}
                    >
                      {column.bypass ? (
                        <span className="text-xs text-muted-foreground">{column.bypass}</span>
                      ) : (
                        <div className="flex items-center gap-1">
                          {column.extend && SAFE_KEY.test(row.key) && SAFE_KEY.test(column.key) && (
                            <RowExtension
                              at={column.extend}
                              where={column.where}
                              vars={{ row: row.key, column: column.key }}
                              context={`${row.title}, ${column.title}`}
                            />
                          )}
                          {SAFE_KEY.test(row.key) && SAFE_KEY.test(column.key)
                            ? column.cells.map((cell) => (
                                <DocumentField
                                  key={`${cell.key ?? ""}${cell.path}`}
                                  where={column.where}
                                  component={cell}
                                  vars={{ row: row.key, column: column.key }}
                                  context={`${row.title}, ${column.title}`}
                                />
                              ))
                            : null}
                        </div>
                      )}
                    </td>
                  ) : null;
                })}
                {columnAfter > 0 && <td aria-hidden />}
                {component.usedBy && (
                  <td className={cn("border-l px-3 py-2", virtual && "border-b")}>
                    <UsedBy
                      uses={data.uses.filter((use) => use.name === row.title)}
                      apps={data.apps}
                    />
                  </td>
                )}
              </tr>
            ) : null;
          })}
          {rowBelow > 0 && (
            <tr aria-hidden style={{ height: rowBelow }}>
              <td />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
