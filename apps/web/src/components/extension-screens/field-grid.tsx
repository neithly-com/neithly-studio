import { useVirtualizer } from "@tanstack/react-virtual";

import {
  DocumentField,
  RowExtension,
  type Where,
} from "#src/components/extension-screens/document-field";
import { useFrameRoom } from "#src/components/extension-screens/frame-room";
import { GridHead } from "#src/components/extension-screens/grid-head";
import {
  COLUMN_WIDTH,
  FIRST_COLUMN,
  ROW_HEIGHT,
  TITLE_WIDTH,
  tableWidth,
  VIRTUAL_FROM,
} from "#src/components/extension-screens/grid-size";
import {
  FieldCell,
  NEW_ROW,
  NewRow,
  RowActions,
  type RowFields,
} from "#src/components/extension-screens/row-fields";
import type { TableComponent, useTableData } from "#src/components/extension-screens/table-data";
import { UsedBy } from "#src/components/permission-uses/used-by";
import { readAt } from "#src/lib/extension-screens";
import { cn } from "#src/lib/utils";

/** A key that may stand in a path of a document: letters, digits, `_` and `-`. */
const SAFE_KEY = /^[A-Za-z0-9_-]+$/;

/**
 * The grid of fields. A big one draws only the rows and columns in view: each icon is a menu, a
 * tooltip and a few readers of its documents, so thousands of them took minutes to show (#2073).
 * It then scrolls inside its frame, with the row names and column names kept in view.
 */
export function FieldGrid({
  component,
  data,
  edit,
  where,
}: {
  component: TableComponent;
  data: ReturnType<typeof useTableData>;
  edit: RowFields;
  where: Where;
}) {
  const rule = edit.rule;
  const leading = rule?.fields ?? [];
  const actions = rule !== undefined && (rule.editable || rule.removable);
  const { say, rows, columns } = data;
  const first = rule ? TITLE_WIDTH : FIRST_COLUMN;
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
                width: tableWidth({
                  first,
                  leading: leading.length,
                  columns: columnsInView.getTotalSize(),
                  usedBy: component.usedBy !== undefined,
                  actions,
                }),
              }
            : undefined
        }
        className={cn(
          "text-sm",
          virtual ? "table-fixed border-separate border-spacing-0" : "w-full border-collapse",
        )}
      >
        <GridHead
          component={component}
          first={first}
          leading={leading}
          say={say}
          columns={columns}
          window={columnWindow}
          before={columnBefore}
          after={columnAfter}
          actions={actions}
          virtual={virtual}
        />
        <tbody>
          {edit.editing === NEW_ROW && rule && (
            <NewRow
              edit={edit}
              where={where}
              title={component.rowTitle ? say(component.rowTitle) : ""}
              span={Math.max(columns.length, 1)}
              usedBy={component.usedBy !== undefined}
            />
          )}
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
                    "px-3 py-2 text-left font-mono font-normal [overflow-wrap:anywhere]",
                    !virtual && (rule ? "min-w-64" : "min-w-44"),
                    virtual && "sticky left-0 z-10 border-b bg-background",
                  )}
                >
                  {edit.editing === row.key && rule ? (
                    <FieldCell
                      title={component.rowTitle ? say(component.rowTitle) : ""}
                      path={rule.title}
                      value={undefined}
                      field={undefined}
                      edit={edit}
                      where={where}
                      mono
                    />
                  ) : (
                    row.title
                  )}
                  {row.subtitle && (
                    <span className="block font-sans text-xs text-muted-foreground">
                      {row.subtitle}
                    </span>
                  )}
                </th>
                {leading.map((field) => (
                  <td
                    key={field.path}
                    className={cn(
                      "px-3 py-2",
                      virtual && "border-b",
                      edit.editing !== row.key && "text-xs text-muted-foreground",
                    )}
                  >
                    <FieldCell
                      field={field}
                      path={field.path}
                      value={readAt(row.value, field.path)}
                      edit={edit.editing === row.key ? edit : undefined}
                      where={where}
                    />
                  </td>
                ))}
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
                      name={row.title}
                      uses={data.uses.filter((use) => use.name === row.title)}
                      apps={data.apps}
                      branch={where.branch}
                    />
                  </td>
                )}
                {actions && (
                  <td className={cn("px-3 py-2", virtual && "border-b")}>
                    <RowActions edit={edit} row={row} />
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
