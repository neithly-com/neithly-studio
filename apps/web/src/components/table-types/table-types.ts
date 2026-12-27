import type { TableColumn } from "@repo/element-index";
import { TABLE_TYPES_PATH, USERS_TYPE } from "@repo/element-index";
import { useState } from "react";

import {
  getReadTableTypesQueryKey,
  useListDrafts,
  useReadTableTypes,
} from "#src/api/generated/api";
import type { TableTypes, TableTypesTypesItem } from "#src/api/generated/api.schemas";
import { TYPE_NAMES } from "#src/components/column-type";
import type { IndexWithDrafts } from "#src/components/index-with-drafts";
import { i18n } from "#src/i18n/i18n";
import { useApplicationsRead } from "#src/lib/applications-read";
import type { MatchedTable, Need, TargetOf } from "#src/lib/data/table-matching";
import { wordsOf } from "#src/lib/data/type-words";
import { inLanguage } from "#src/lib/in-language";

// What the tables of a project are for (ADR 0100), as every screen that shows it reads it.

/** The id of an extension of its key: `acme--teams` is `acme/teams`. */
export const extensionIdOf = (key: string) => key.replace("--", "/");

/** What a type is called, and who brings it. */
export type NamedType = Pick<TableTypesTypesItem, "type" | "label" | "labels" | "extension">;

/** What a type is called: that of the tool by the console, another by its extension, in the language shown. */
export const typeLabel = ({ type, label, labels }: Pick<NamedType, "type" | "label" | "labels">) =>
  type === USERS_TYPE ? i18n.t("tableTypes:users") : inLanguage(label, labels);

/** What a column asked for is called, in the language shown. */
export const needLabel = ({ label, labels }: Pick<Need, "label" | "labels">) =>
  inLanguage(label, labels);

/** The types of a branch, its drafts included. An environment with no branch reads the default one. */
export function useTableTypes(
  projectId: string,
  branch: string | null | undefined,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const fallback = useApplicationsRead(branch || !enabled ? undefined : projectId || undefined);
  const named = branch ?? fallback.data?.branch ?? undefined;
  // Read again once the drafts of the branch say its types otherwise, whoever wrote them: an extension
  // added, a draft given up, a line written by hand, a commit.
  const drafts = useListDrafts(
    projectId,
    { branch: branch ?? "" },
    { query: { enabled: enabled && !!branch, staleTime: 10_000 } },
  );
  const draft = drafts.data?.drafts.find(({ path }) => path === TABLE_TYPES_PATH);
  const params = { branch: named ?? "" };
  const read = useReadTableTypes(projectId, params, {
    query: {
      queryKey: [
        ...getReadTableTypesQueryKey(projectId, params),
        drafts.data?.head,
        draft?.updatedAt,
      ],
      enabled: enabled && named !== undefined && !(branch && drafts.isPending),
      retry: false,
      staleTime: 10_000,
    },
  });
  // Those of before stay on screen while they are read again, and when that fails: a new draft is
  // another key, which has nothing of its own yet.
  const [last, setLast] = useState<{ projectId: string; data: TableTypes }>();
  if (read.data && read.data !== last?.data) setLast({ projectId, data: read.data });
  const kept = last?.projectId === projectId && last.data.branch === named ? last.data : undefined;
  return {
    types: (read.data ?? kept)?.types,
    /** Why there are none to show, when they cannot be read. */
    error: (read.data ?? kept) ? undefined : read.error,
    /** Read again now: `data` only when that succeeded. */
    refetch: async () => {
      const { data, error } = await read.refetch();
      return error ? { error } : { types: data?.types };
    },
  };
}

/** The type of each table that has one, by table name. Empty when unread: a tag is a decoration. */
export function useTypeOfTables(projectId: string, branch: string | null | undefined) {
  const read = useTableTypes(projectId, branch);
  return new Map<string, NamedType>(
    (read.types ?? []).flatMap((type) => type.tables.map(({ table }) => [table, type] as const)),
  );
}

/** The tables of the project's own, that a type can be given to: neither an extension's nor one it left. */
export const ownTables = (elements: IndexWithDrafts["elements"] | undefined): MatchedTable[] =>
  (elements ?? []).flatMap((element) =>
    element.kind === "table" &&
    element.name !== undefined &&
    /^packages\/db\/src\/(?!kept\/)/.test(element.path)
      ? [element]
      : [],
  );

/** What a new table is recognised by: `createTable` gives it a uuid. */
const NEW_ID: TableColumn = {
  name: "id",
  type: "uuid",
  at: { from: 0, to: 0, line: 1, endLine: 1 },
};

/** The column that identifies the rows a link points at: of `self`, or of the table with a type. */
export function targetsIn(
  tables: readonly MatchedTable[],
  types: readonly Pick<TableTypesTypesItem, "type" | "tables">[],
  /** What is being chosen, which comes before what is written; `self` for the table itself. */
  chosen: Readonly<Record<string, { table: string; created: boolean; id: string | undefined }>>,
): TargetOf {
  return (type) => {
    const now = chosen[type];
    if (now?.created) return NEW_ID;
    const typed = types.find((each) => each.type === type)?.tables[0];
    const at = now ?? typed;
    return tables
      .find(({ name }) => name === at?.table)
      ?.columns.find(({ name }) => name === at?.id);
  };
}

/** The kind of a column in the words of the console: « texte », not `varchar`. */
export const kindWords = (type: string) => wordsOf(TYPE_NAMES[type] ?? type);
