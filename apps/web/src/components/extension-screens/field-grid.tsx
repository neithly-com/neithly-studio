import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import {
  DocumentField,
  RowExtension,
  type Where,
} from "#src/components/extension-screens/document-field";
import { GridHead } from "#src/components/extension-screens/grid-head";
import {
  COLUMN_WIDTH,
  FIRST_COLUMN,
  LEADING_WIDTH,
  tableWidth,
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
import { Cell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { useTableWindow } from "#src/components/table/use-table-window";
import { readAt } from "#src/lib/extension-screens";
import { cn } from "#src/lib/utils";

/** A key that may stand in a path of a document: letters, digits, `_` and `-`. */
const SAFE_KEY = /^[A-Za-z0-9_-]+$/;

/**
 * The field that names a table of the project is code, as the name of the row is. The Permissions
 * extension declares it as a plain text field at this path, with no `from` to say so; declaring it
 * `select` from the tables would make `FieldCell` draw it in code type with no rule here.
 */
const TABLE_PATH = "table";

/**
 * The grid of fields. A big one draws only the rows and columns in view: each icon is a menu, a
 * tooltip and a few readers of its documents, so thousands of them took minutes to show (#2073).
 * It then scrolls inside its frame, with the column titles kept in view; the name of the row is kept
 * in view in any size (`TableFrame`).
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
  const { t } = useTranslation("screens");
  const rule = edit.rule;
  const leading = rule?.fields ?? [];
  const actions = rule !== undefined && (rule.editable || rule.removable);
  const { say, rows, columns } = data;
  const view = useTableWindow({
    rows: rows.length,
    columns: columns.length,
    columnWidth: COLUMN_WIDTH,
  });
  const { windowed } = view;
  const before = view.columns.before;
  const after = view.columns.after;
  const usedBy = component.usedBy !== undefined;
  // The columns after the roles, as a reader counts them: the title, the fields, the roles, what ends the row.
  const wholeColumns = 1 + leading.length + columns.length + (usedBy ? 1 : 0) + (actions ? 1 : 0);
  const rest = tableWidth({
    first: 0,
    leading: leading.length,
    columns: view.columns.total,
    usedBy,
    actions,
  });
  return (
    <TableFrame
      label={
        component.rowTitle ? t("grid.label", { rows: say(component.rowTitle) }) : t("grid.unnamed")
      }
      room={windowed ? "window" : "content"}
      view={view}
      firstWidth={`${FIRST_COLUMN}px`}
      minWidth={windowed ? `calc(var(--first) + ${rest}px)` : undefined}
      size={windowed ? { rows: rows.length, columns: wholeColumns } : undefined}
    >
      <GridHead
        component={component}
        leading={leading}
        say={say}
        columns={columns}
        window={view.columns.indexes}
        before={before}
        after={after}
        actions={actions}
        windowed={windowed}
      />
      <tbody>
        {edit.editing === NEW_ROW && rule && (
          <NewRow
            edit={edit}
            where={where}
            title={component.rowTitle ? say(component.rowTitle) : ""}
            span={Math.max(columns.length, 1)}
            usedBy={usedBy}
          />
        )}
        {view.rows.above > 0 && (
          <tr aria-hidden style={{ height: view.rows.above }}>
            <td />
          </tr>
        )}
        {view.rows.indexes.map((index) => {
          const row = rows[index];
          return row ? (
            <tr
              key={row.key}
              data-index={index}
              ref={view.rows.measure}
              aria-rowindex={windowed ? index + 2 : undefined}
            >
              <RowHead className="font-mono" aria-colindex={windowed ? 1 : undefined}>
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
              </RowHead>
              {leading.map((field, at) => {
                const value = readAt(row.value, field.path);
                const editing = edit.editing === row.key;
                return (
                  <Cell
                    key={field.path}
                    cut={!editing && typeof value === "string" ? value : undefined}
                    aria-colindex={windowed ? 2 + at : undefined}
                    // The width of the column less the padding of the cell.
                    style={{ "--cut": `calc(${LEADING_WIDTH}px - 1.5rem)` } as CSSProperties}
                    className={cn(!editing && "text-xs text-muted-foreground")}
                  >
                    <FieldCell
                      field={field}
                      path={field.path}
                      value={value}
                      edit={editing ? edit : undefined}
                      where={where}
                      mono={field.path === TABLE_PATH}
                    />
                  </Cell>
                );
              })}
              {before > 0 && <td aria-hidden />}
              {view.columns.indexes.map((at) => {
                const column = columns[at];
                return column ? (
                  <Cell
                    key={`${column.where.extension}/${column.key}`}
                    aria-colindex={windowed ? 2 + leading.length + at : undefined}
                    className={cn(column.startsGroup && "border-l")}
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
                  </Cell>
                ) : null;
              })}
              {after > 0 && <td aria-hidden />}
              {component.usedBy && (
                <Cell
                  className="border-l"
                  aria-colindex={windowed ? 2 + leading.length + columns.length : undefined}
                >
                  <UsedBy
                    name={row.title}
                    uses={data.uses.filter((use) => use.name === row.title)}
                    apps={data.apps}
                    branch={where.branch}
                  />
                </Cell>
              )}
              {actions && (
                <Cell
                  aria-colindex={
                    windowed ? 2 + leading.length + columns.length + (usedBy ? 1 : 0) : undefined
                  }
                >
                  <RowActions edit={edit} row={row} />
                </Cell>
              )}
            </tr>
          ) : null;
        })}
        {view.rows.below > 0 && (
          <tr aria-hidden style={{ height: view.rows.below }}>
            <td />
          </tr>
        )}
      </tbody>
    </TableFrame>
  );
}
