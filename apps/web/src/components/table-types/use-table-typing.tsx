import type { IndexedTable } from "@repo/element-index";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import {
  getReadDraftQueryKey,
  getReadTableTypesQueryKey,
  setTableType,
} from "#src/api/generated/api";
import { useServerMessages } from "#src/components/extensions/server-messages";
import type { IndexWithDrafts } from "#src/components/index-with-drafts";
import { repositoryRefusal } from "#src/components/repository-refusal";
import type { TableFormEdits } from "#src/components/table-form";
import { type SetType, TableTypeSection } from "#src/components/table-types/table-type-section";
import { ownTables, typeLabel, useTableTypes } from "#src/components/table-types/table-types";
import { listOf } from "#src/lib/format";
import { useCanWrite } from "#src/lib/rights";

/**
 * The types of the tables of a file, beside its forms: the section that changes one, and the
 * writes of the form that a type follows (a column it uses renamed, or removed).
 */
export function useTableTyping({
  projectId,
  branch,
  index,
  locked,
  settle,
  onWritten,
}: {
  projectId: string;
  branch: string;
  index: IndexWithDrafts | undefined;
  locked: boolean;
  /** Everything typed in the file is on the server, which writes over its drafts. */
  settle: () => Promise<void>;
  /** The files the server wrote as drafts. */
  onWritten: (files: readonly string[]) => void;
}) {
  const { t } = useTranslation("tableTypes");
  const { refusal } = useServerMessages();
  const queryClient = useQueryClient();
  const canWrite = useCanWrite();
  const read = useTableTypes(projectId, branch);
  const types = read.data?.types ?? [];
  const tables = ownTables(index?.elements);

  const set: SetType = async (change) => {
    try {
      await settle();
      const { files } = await setTableType(projectId, { branch, ...change });
      onWritten(files);
      await Promise.all([
        ...files.map((path) =>
          queryClient.invalidateQueries({
            queryKey: getReadDraftQueryKey(projectId, { branch, path }),
          }),
        ),
        queryClient.invalidateQueries({
          queryKey: getReadTableTypesQueryKey(projectId, { branch }),
        }),
      ]);
      return undefined;
    } catch (error) {
      return t("notChanged", { reason: refusal(error, "") ?? repositoryRefusal(error) });
    }
  };

  /** The table as it is matched, with the type it has. */
  const typedOf = (table: IndexedTable) =>
    types.flatMap((type) =>
      type.tables.flatMap((typed) => (typed.table === table.name ? [{ type, typed }] : [])),
    )[0];

  /** What a column answers, in words: none when nothing relies on it. */
  const usesOf = (table: IndexedTable, column: string) => {
    const found = typedOf(table);
    if (!found) return [];
    const { type, typed } = found;
    return [
      ...(typed.id === column ? [`${t("identifier")} (${typeLabel(type)})`] : []),
      ...(typed.name.includes(column) ? [`${t("displayName")} (${typeLabel(type)})`] : []),
      ...type.asked.flatMap(({ extension, columns }) =>
        columns
          .filter(({ name }) => typed.columns[extension.key]?.[name] === column)
          .map(({ label }) => `${label} (${extension.name})`),
      ),
    ];
  };

  /** The matching of a table once one of its columns has another name. */
  const renamed = (table: IndexedTable, from: string, to: string): Promise<string | undefined> => {
    const found = typedOf(table);
    if (!found || usesOf(table, from).length === 0) return Promise.resolve(undefined);
    const now = (column: string) => (column === from ? to : column);
    const { type, typed } = found;
    return set({
      match: {
        type: type.type,
        table: { name: typed.table },
        id: now(typed.id),
        name: typed.name.map(now),
        columns: Object.fromEntries(
          Object.entries(typed.columns).map(([key, columns]) => [
            key,
            Object.fromEntries(
              Object.entries(columns).map(([need, column]) => [need, { column: now(column) }]),
            ),
          ]),
        ),
      },
    });
  };

  return {
    /** The part of the form of a table: none for one of an extension, or that nobody may change. */
    section(table: IndexedTable): ReactNode {
      const { name } = table;
      const own = name !== undefined && tables.some((each) => each.name === name);
      if (!own || types.length === 0 || (!canWrite && !typedOf(table))) return null;
      return (
        <TableTypeSection
          table={{ ...table, name }}
          tables={tables}
          types={types}
          disabled={locked || !canWrite}
          onSet={set}
        />
      );
    },
    /** The writes of the form of a table, its type kept true to its columns. */
    follow: (table: IndexedTable, edits: TableFormEdits): TableFormEdits => ({
      edit: (edit) => {
        const column =
          edit.kind === "column-remove"
            ? table.columns.find(({ at }) => at.from === edit.at)?.name
            : undefined;
        const uses = column === undefined ? [] : usesOf(table, column);
        return uses.length > 0
          ? Promise.resolve(t("usedBy", { column, uses: listOf(uses) }))
          : edits.edit(edit);
      },
      rename: async (column, name) =>
        (await edits.rename(column, name)) ?? renamed(table, column.name, name),
    }),
  };
}
