import { type ExtensionScreenComponent, sayIn } from "@repo/schemas";
import { useQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { documentQuery, fill, type Where } from "#src/components/extension-screens/document-field";
import { useIndexWithDrafts } from "#src/components/index-with-drafts";
import { EXTENSION_PACKAGE, filling, isInstalled, readAt } from "#src/lib/extension-screens";
import { fold } from "#src/lib/fold";

export type TableComponent = Extract<ExtensionScreenComponent, { type: "table" }>;
export type ColumnComponent = Extract<ExtensionScreenComponent, { type: "column" }>;

/** One column to draw: its words, its cells, and the extension whose data its cells read. */
export interface Drawn {
  key: string;
  title: string;
  badge?: string | undefined;
  /** More badges, from the flags the element holds. */
  badges?: string[] | undefined;
  /** A line before it: where roles end and profiles begin. */
  startsGroup?: boolean | undefined;
  /** Said in place of the cells: this column's role goes beyond every right. */
  bypass?: string | undefined;
  cells: ColumnComponent["cells"];
  /** A slot opened once per cell, before its icons (the scope of the row). */
  extend?: string | undefined;
  where: Where;
}

/** The same screen reading the data of another extension: only to read, never to write. */
const readerOf = (from: Where, extension: string | undefined): Where =>
  extension === undefined ? from : { ...from, extension };

/**
 * What a table draws, read from the screen and from the documents it names: its rows, its columns
 * (written, made one per element of an array, or brought through a slot), the notes about documents
 * that are not shared, and the corner marks the legend explains. The plain grid and the heat map
 * both draw from it (#2073).
 */
export function useTableData(component: TableComponent, where: Where, search: string) {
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
      column.each
        ? [{ from: readerOf(from, column.each.extension), file: column.each.document }]
        : [],
    ),
    // A heat map reads the documents of its cells itself, to value each one.
    ...(component.heat
      ? sources.flatMap(({ column, from }) =>
          column.cells.map((cell) => ({ from, file: cell.document })),
        )
      : []),
    ...("document" in component.rows
      ? [{ from: readerOf(where, component.rows.extension), file: component.rows.document }]
      : []),
  ];
  /** The documents of other extensions that a column or the rows read, and that they do not share. */
  const unshared: string[] = [];
  const asked = (extension: string | undefined, file: string) => {
    if (extension === undefined || extension === where.extension) return;
    const declared = where.documents
      .find((one) => one.extension === extension)
      ?.declarations.find((one) => one.file === file);
    if (!declared?.shared) unshared.push(extension);
  };
  for (const { column } of sources)
    if (column.each) asked(column.each.extension, column.each.document);
  if ("document" in component.rows) asked(component.rows.extension, component.rows.document);

  const documents = useQueries({
    queries: wanted.map(({ from, file }) => documentQuery(from, file)),
  });
  const valueOf = (from: Where, file: string) =>
    documents[wanted.findIndex((one) => one.from.extension === from.extension && one.file === file)]
      ?.data?.value;
  /** Only a document the other extension declared shared is read; otherwise there is nothing. */
  const valueRead = (extension: string | undefined, from: Where, file: string) =>
    extension !== undefined && unshared.includes(extension)
      ? undefined
      : valueOf(readerOf(from, extension), file);

  const index = useIndexWithDrafts(where.projectId, where.branch, {
    enabled: "tool" in component.rows || component.usedBy !== undefined,
  });
  // Where the code asks for each permission, and how many apps it lives in (their folder is named
  // in a path only when there are several).
  const uses = index.data?.permissionUses ?? [];
  const apps = new Set(uses.map((use) => /^apps\/([^/]+)\//.exec(use.path)?.[1])).size;

  const extensionTables = "tool" in component.rows && component.rows.extensionTables;
  const allRows: {
    key: string;
    title: string;
    subtitle?: string;
    index?: number;
    value?: unknown;
  }[] =
    "tool" in component.rows
      ? (index.data?.elements ?? [])
          .flatMap((element) =>
            element.kind === "table" &&
            element.name !== undefined &&
            // A table an extension brings lives in its package folder, `packages/owner--name/`.
            (extensionTables || !EXTENSION_PACKAGE.test(element.path))
              ? [element.name]
              : [],
          )
          .toSorted((a, b) => a.localeCompare(b))
          .map((name) => ({ key: name, title: name }))
      : (() => {
          const rule = component.rows;
          const found = readAt(valueRead(rule.extension, where, rule.document), rule.path);
          return (Array.isArray(found) ? found : []).flatMap((row, index) => {
            const key = readAt(row, rule.key);
            const title = readAt(row, rule.title);
            // One muted line under the title: what each path holds, said by its own text if any.
            const subtitle = (rule.subtitle ?? [])
              .flatMap((each) => {
                const value = readAt(row, each.path);
                if (typeof value !== "string" || value === "") return [];
                return [each.text ? say(each.text).replace("{value}", value) : value];
              })
              .join(" · ");
            return typeof key === "string" && typeof title === "string"
              ? [{ key, title, subtitle, index, value: row }]
              : [];
          });
        })();

  const rows = allRows.filter((row) => fold(row.title).includes(fold(search.trim())));

  /** The strongest weight among the options a cell's fields have chosen: what a heat map shows. */
  const weightOf = (row: string, column: Drawn) => {
    let strongest: number | undefined;
    for (const cell of column.cells) {
      const value = readAt(
        valueOf(column.where, cell.document),
        fill(cell.path, { row, column: column.key, field: cell.key }),
      );
      const weight = (cell.options ?? []).find((each) => each.value === value)?.weight;
      if (weight !== undefined && (strongest === undefined || weight > strongest))
        strongest = weight;
    }
    return strongest ?? 0;
  };
  /** What a heat-map cell holds, one right per line, for its tooltip: the colour is never alone. */
  const detailOf = (row: string, column: Drawn) =>
    column.cells.flatMap((cell) => {
      const value = readAt(
        valueOf(column.where, cell.document),
        fill(cell.path, { row, column: column.key, field: cell.key }),
      );
      const option = (cell.options ?? []).find((each) => each.value === value);
      return option?.state === "none" || !option
        ? []
        : [
            `${cell.label ? say(cell.label, column.where) : ""}: ${say(option.label, column.where)}`,
          ];
    });
  const stepOf = (weight: number) =>
    component.heat?.scale.find((step) => weight <= step.max) ?? component.heat?.scale.at(-1);

  const columns: Drawn[] = sources.flatMap(({ column, from }) => {
    if (column.each) {
      const rule = column.each;
      const found = readAt(valueRead(rule.extension, from, rule.document), rule.path);
      return (Array.isArray(found) ? found : []).flatMap((element) => {
        const key = readAt(element, rule.key);
        const title = readAt(element, rule.title);
        const badge = rule.badge ? readAt(element, rule.badge) : undefined;
        const root = valueRead(rule.extension, from, rule.document);
        return typeof key === "string" && typeof title === "string"
          ? [
              {
                key,
                title,
                // The badge of each element, else the one the column says for all of them.
                badge:
                  typeof badge === "string"
                    ? badge
                    : column.badge
                      ? say(column.badge, from)
                      : undefined,
                badges: (rule.badges ?? [])
                  .filter((each) =>
                    each.when !== undefined
                      ? readAt(element, each.when) === true
                      : each.keyAt !== undefined && readAt(root, each.keyAt) === key,
                  )
                  .map((each) => say(each.text, from)),
                startsGroup: column.startsGroup,
                bypass:
                  rule.bypass &&
                  readAt(element, rule.bypass.when) === true &&
                  (rule.bypass.with === undefined || readAt(root, rule.bypass.with) === true)
                    ? say(rule.bypass.text, from)
                    : undefined,
                cells: column.cells,
                extend: column.extend?.at,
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
            startsGroup: column.startsGroup,
            cells: column.cells,
            extend: column.extend?.at,
            where: from,
          },
        ]
      : [];
  });

  // The corner marks other extensions give to the icons (the scope of a right), once each, said by
  // the label of the option that carries them: the legend explains them (#1906).
  // The first option of a mark is the general one (« their group »), the later ones refine it (n+1…).
  const marks = [
    ...new Map(
      firstOfEach(
        [
          ...new Set(
            columns.flatMap((column) => [
              ...(column.extend ? [column.extend] : []),
              // The slot of each icon (the scope of one action) carries marks too.
              ...column.cells.flatMap((cell) =>
                cell.type === "field" && cell.extend ? [cell.extend.at] : [],
              ),
            ]),
          ),
        ]
          .flatMap((at) => filling(where.screens, at, "multiple"))
          .flatMap((contribution) =>
            contribution.screen.body.flatMap((part) =>
              part.type === "choice-group"
                ? part.options.flatMap((option) =>
                    option.mark
                      ? [
                          [
                            option.mark,
                            sayIn(i18n.language, option.label, contribution.messages),
                          ] as const,
                        ]
                      : [],
                  )
                : [],
            ),
          ),
      ),
    ),
  ];
  // An extension that is not installed has no columns to share: the grid just has none of them
  // and says nothing, so that a screen naming the profiles does not talk of them without Profiles.
  const notShared = unshared.filter((extension) => isInstalled(where, { extension }));
  return { say, unshared: notShared, rows, columns, marks, uses, apps, weightOf, detailOf, stepOf };
}

/** Keeps the first entry of each key, in order. */
function firstOfEach<T extends readonly [string, unknown]>(entries: T[]): T[] {
  return entries.filter((entry, at) => entries.findIndex((one) => one[0] === entry[0]) === at);
}
