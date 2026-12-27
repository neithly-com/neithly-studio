import type { IndexedTable } from "@repo/element-index";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";

import {
  getReadDraftQueryKey,
  getReadTableTypesQueryKey,
  setTableType,
} from "#src/api/generated/api";
import type { TableTypesTypesItem } from "#src/api/generated/api.schemas";
import { useServerMessages } from "#src/components/extensions/server-messages";
import type { IndexWithDrafts } from "#src/components/index-with-drafts";
import { Loading, LoadError } from "#src/components/load-state";
import { repositoryRefusal } from "#src/components/repository-refusal";
import type { TableFormEdits } from "#src/components/table-form";
import { type SetType, TableTypeSection } from "#src/components/table-types/table-type-section";
import {
  needLabel,
  ownTables,
  typeLabel,
  useTableTypes,
} from "#src/components/table-types/table-types";
import { listOf } from "#src/lib/format";
import { logFailure } from "#src/lib/log-failure";
import { useCanWrite } from "#src/lib/rights";

type Types = readonly TableTypesTypesItem[];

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
  const tables = ownTables(index?.elements);

  // The change under way: what it writes counts for the next question.
  const writing = useRef<Promise<unknown>>(undefined);
  const set: SetType = (change) => {
    const written = write(change);
    writing.current = written;
    return written;
  };
  const write: SetType = async (change) => {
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
      logFailure("the type of a table", error);
      return t("notChanged", { reason: refusal(error, "") ?? repositoryRefusal(error) });
    }
  };

  /** The types as they are now, those on screen may be older: what uses a column is never guessed. */
  const readTypes = async () => {
    await writing.current;
    return read.refetch();
  };
  const unread = (column: string, error: unknown) => {
    const reason = refusal(error, "");
    return reason ? t("form.usesUnreadFor", { column, reason }) : t("form.usesUnread", { column });
  };

  /** The table as it is matched, with the type it has. */
  const typedOf = (types: Types, table: IndexedTable) =>
    types.flatMap((type) =>
      type.tables.flatMap((typed) => (typed.table === table.name ? [{ type, typed }] : [])),
    )[0];

  /** What a column answers, in words: none when nothing relies on it. */
  const usesOf = (types: Types, table: IndexedTable, column: string) => {
    const found = typedOf(types, table);
    if (!found) return [];
    const { type, typed } = found;
    return [
      ...(typed.id === column ? [`${t("identifier")} (${typeLabel(type)})`] : []),
      ...(typed.name.includes(column) ? [`${t("displayName")} (${typeLabel(type)})`] : []),
      ...type.asked.flatMap(({ extension, columns }) =>
        columns
          .filter(({ name }) => typed.columns[extension.key]?.[name] === column)
          .map((need) => `${needLabel(need)} (${extension.name})`),
      ),
    ];
  };

  /** The matching of a table once one of its columns has another name. */
  const renamed = (
    types: Types,
    table: IndexedTable,
    from: string,
    to: string,
  ): Promise<string | undefined> => {
    const found = typedOf(types, table);
    if (!found || usesOf(types, table, from).length === 0) return Promise.resolve(undefined);
    const now = (column: string) => (column === from ? to : column);
    const { type, typed } = found;
    return set({
      match: {
        type: type.type,
        table: { name: typed.table },
        id: now(typed.id),
        name: typed.name.map(now),
        // What is asked now: `table-types.ts` may still answer what an extension asked before.
        columns: Object.fromEntries(
          type.asked.map(({ extension: { key }, columns }) => [
            key,
            Object.fromEntries(
              columns.flatMap(({ name }) => {
                const column = typed.columns[key]?.[name];
                return column === undefined ? [] : [[name, { column: now(column) }]];
              }),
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
      if (!own) return null;
      const { types } = read;
      if (!types) {
        return read.error ? (
          <LoadError onRetry={read.refetch}>
            {refusal(read.error, "") ?? t("form.unread")}
          </LoadError>
        ) : (
          <Loading>{t("form.reading")}</Loading>
        );
      }
      if (types.length === 0 || (!canWrite && !typedOf(types, table))) return null;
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
      edit: async (edit) => {
        const column =
          edit.kind === "column-remove"
            ? table.columns.find(({ at }) => at.from === edit.at)?.name
            : undefined;
        if (column === undefined) return edits.edit(edit);
        const { types, error } = await readTypes();
        if (!types) return unread(column, error);
        const uses = usesOf(types, table, column);
        return uses.length > 0 ? t("usedBy", { column, uses: listOf(uses) }) : edits.edit(edit);
      },
      rename: async (column, name) => {
        const { types, error } = await readTypes();
        if (!types) return unread(column.name, error);
        return (await edits.rename(column, name)) ?? renamed(types, table, column.name, name);
      },
    }),
  };
}
