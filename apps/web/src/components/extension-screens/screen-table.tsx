import { type ExtensionScreenComponent, sayIn } from "@repo/schemas";
import { useQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import {
  DocumentField,
  documentQuery,
  type Where,
} from "#src/components/extension-screens/document-field";
import { useIndexWithDrafts } from "#src/components/index-with-drafts";
import { filling, readAt } from "#src/lib/extension-screens";

type TableComponent = Extract<ExtensionScreenComponent, { type: "table" }>;
type ColumnComponent = Extract<ExtensionScreenComponent, { type: "column" }>;

/** One column to draw: its words, its cells, and the extension whose data its cells read. */
interface Drawn {
  key: string;
  title: string;
  badge?: string | undefined;
  cells: ColumnComponent["cells"];
  where: Where;
}

/** A key that may stand in a path of a document: letters, digits, `_` and `-`. */
const SAFE_KEY = /^[A-Za-z0-9_-]+$/;

/**
 * A grid of fields, one cell per row and column (ADR 0090). Rows come from the tables of the
 * project or from an array of a document; columns are written in the screen, made one per element
 * of an array, or brought by other extensions through a slot: each cell reads and writes the data
 * of the extension that brought its column.
 */
export function TableView({ component, where }: { component: TableComponent; where: Where }) {
  const { i18n } = useTranslation("screens");
  const say = (words: Parameters<typeof sayIn>[1], from = where) =>
    sayIn(i18n.language, words, from.messages);

  // Every column, with the extension it comes from.
  const sources: { column: ColumnComponent; from: Where }[] = component.columns.flatMap((each) => {
    if (each.type === "column") return [{ column: each, from: where }];
    return filling(where.screens, each.at, each.mode).flatMap((contribution) =>
      contribution.screen.body.flatMap((part) =>
        part.type === "column"
          ? [
              {
                column: part,
                from: {
                  ...where,
                  extension: contribution.extension,
                  messages: contribution.messages,
                },
              },
            ]
          : [],
      ),
    );
  });

  const wanted = [
    ...sources.flatMap(({ column, from }) =>
      column.each ? [{ from, file: column.each.document }] : [],
    ),
    ...("document" in component.rows ? [{ from: where, file: component.rows.document }] : []),
  ];
  const documents = useQueries({
    queries: wanted.map(({ from, file }) => documentQuery(from, file)),
  });
  const valueOf = (from: Where, file: string) =>
    documents[wanted.findIndex((one) => one.from.extension === from.extension && one.file === file)]
      ?.data?.value;

  const index = useIndexWithDrafts(where.projectId, where.branch, {
    enabled: "tool" in component.rows,
  });

  const rows: { key: string; title: string }[] =
    "tool" in component.rows
      ? (index.data?.elements ?? [])
          .flatMap((element) =>
            element.kind === "table" && element.name !== undefined ? [element.name] : [],
          )
          .toSorted((a, b) => a.localeCompare(b))
          .map((name) => ({ key: name, title: name }))
      : (() => {
          const rule = component.rows;
          const read = readAt(valueOf(where, rule.document), rule.path);
          return (Array.isArray(read) ? read : []).flatMap((row) => {
            const key = readAt(row, rule.key);
            const title = readAt(row, rule.title);
            return typeof key === "string" && typeof title === "string" ? [{ key, title }] : [];
          });
        })();

  const columns: Drawn[] = sources.flatMap(({ column, from }) => {
    if (column.each) {
      const rule = column.each;
      const read = readAt(valueOf(from, rule.document), rule.path);
      return (Array.isArray(read) ? read : []).flatMap((element) => {
        const key = readAt(element, rule.key);
        const title = readAt(element, rule.title);
        const badge = rule.badge ? readAt(element, rule.badge) : undefined;
        return typeof key === "string" && typeof title === "string"
          ? [
              {
                key,
                title,
                badge: typeof badge === "string" ? badge : undefined,
                cells: column.cells,
                where: from,
              },
            ]
          : [];
      });
    }
    return column.key
      ? [
          {
            key: column.key,
            title: column.title ? say(column.title, from) : column.key,
            badge: column.badge ? say(column.badge, from) : undefined,
            cells: column.cells,
            where: from,
          },
        ]
      : [];
  });

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="px-3 py-2 font-normal">
                {component.rowTitle ? say(component.rowTitle) : null}
              </th>
              {columns.map((column) => (
                <th
                  key={`${column.where.extension}/${column.key}`}
                  className="px-3 py-2 font-normal"
                >
                  <span>{column.title}</span>
                  {column.badge && (
                    <span className="ml-1.5 rounded-md border px-1.5 text-xs">{column.badge}</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b last:border-b-0">
                <th scope="row" className="px-3 py-2 text-left font-mono font-normal">
                  {row.title}
                </th>
                {columns.map((column) => (
                  <td key={`${column.where.extension}/${column.key}`} className="px-3 py-2">
                    <div className="flex items-center gap-1">
                      {SAFE_KEY.test(row.key) && SAFE_KEY.test(column.key)
                        ? column.cells.map((cell) => (
                            <DocumentField
                              key={cell.path}
                              where={column.where}
                              component={{
                                ...cell,
                                path: cell.path
                                  .replaceAll("{row}", row.key)
                                  .replaceAll("{column}", column.key),
                              }}
                            />
                          ))
                        : null}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {component.legend && (
        <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground">
          {component.legend.map((each, at) => (
            // eslint-disable-next-line react/no-array-index-key
            <li key={at}>{say(each.text)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
