import { ArrowRight, Link2, Table2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { AdminTablesTablesItem } from "#src/api/generated/api.schemas";
import { breakable } from "#src/components/database/breakable";
import { shortType } from "#src/components/database/column-kinds";
import { ExtensionTag } from "#src/components/extensions/extension-tag";
import { SearchField } from "#src/components/list-head";
import { type NamedType, useTypeOfTables } from "#src/components/table-types/table-types";
import { TypeTag } from "#src/components/table-types/type-tag";
import { TypeBadge } from "#src/components/ui/type-badge";

/** Whether a table answers a search: its name, or one of its columns, as typed anywhere in it. */
function answers(table: AdminTablesTablesItem, search: string) {
  const wanted = search.trim().toLowerCase();
  return (
    wanted === "" ||
    table.name.toLowerCase().includes(wanted) ||
    table.columns.some((column) => column.name.toLowerCase().includes(wanted))
  );
}

/**
 * The home of the data: a card per table of the code, under a search over the free width, for a
 * project that has many (CO-7). A card shows the row of its table and opens its rows.
 */
export function TablesHome({
  tables,
  extensionTables,
  projectId,
  branch,
  onOpen,
}: {
  tables: readonly AdminTablesTablesItem[];
  /** The extension that brought each table it did, by table name. */
  extensionTables: ReadonlyMap<string, string>;
  projectId: string;
  /** The branch the environment follows; its default branch when it follows none. */
  branch: string | undefined;
  onOpen: (table: string) => void;
}) {
  const { t } = useTranslation("database");
  const [typed, setTyped] = useState("");
  const types = useTypeOfTables(projectId, branch);
  const shown = tables.filter((table) => answers(table, typed));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchField label={t("home.search")} maxLength={200} value={typed} onChange={setTyped} />
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("home.noMatch")}</p>
      ) : (
        <ul
          aria-label={t("home.tables")}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
        >
          {shown.map((table) => (
            <li key={table.name}>
              <TableCard
                table={table}
                extension={extensionTables.get(table.name)}
                type={types.get(table.name)}
                onOpen={() => onOpen(table.name)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The columns a card shows before it says how many more there are: the height of every card. */
const SHOWN_COLUMNS = 8;

/**
 * A table as Xano shows one (CO-7, owner's capture): its name, then its row as an object in the
 * code colours, each column with its type, its key and the table it points to. Same height for all,
 * so the grid reads in rows; the rest of a long table is counted, and opens with the card.
 */
export function TableCard({
  table,
  extension,
  type,
  onOpen,
}: {
  table: AdminTablesTablesItem;
  extension: string | undefined;
  type: NamedType | undefined;
  onOpen: () => void;
}) {
  const { t } = useTranslation("database");
  const pointsTo = new Map(
    table.foreignKeys
      .filter((key) => key.columns.length === 1)
      .map((key) => [key.columns[0], key.table] as const),
  );
  const shown = table.columns.slice(0, SHOWN_COLUMNS);
  const more = table.columns.length - shown.length;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="hit-area flex h-full w-full min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-left transition-colors outline-none hover:border-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2.5">
        <Table2 aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        {/* The tags go under a name that does not fit beside them, rather than cutting it mid-word. */}
        <span className="min-w-[40%] flex-1 font-mono text-sm font-medium break-words">
          {breakable(table.name)}
        </span>
        {type && <TypeTag type={type} />}
        {extension !== undefined && <ExtensionTag id={extension} />}
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {t("home.columns", { count: table.columns.length })}
        </span>
      </span>
      <span className="flex flex-1 flex-col border-t bg-muted/40 px-3 py-2 font-mono text-xs leading-5">
        <span className="text-code-punctuation">{"{"}</span>
        {/* A long name wraps, after an underscore, rather than being cut: a card has no room to tell it whole elsewhere. */}
        {shown.map((column) => {
          const target = pointsTo.get(column.name);
          return (
            <span
              key={column.name}
              className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 pl-3"
            >
              <span className="min-w-0 break-words text-code-key">
                {breakable(column.name)}
                {!column.notNull && <span className="text-code-punctuation">?</span>}
                <span className="text-code-punctuation">:</span>
              </span>
              <TypeBadge type={shortType(column.type)} className="shrink-0" />
              {column.primaryKey && (
                <span className="shrink-0 rounded-sm bg-primary/15 px-1 text-[0.625rem] leading-4 font-semibold text-primary">
                  {t("home.primary")}
                </span>
              )}
              {target !== undefined && (
                <span className="flex min-w-0 items-baseline gap-0.5 text-muted-foreground">
                  <ArrowRight aria-hidden className="size-3 shrink-0 self-center" />
                  <span className="break-words">{breakable(target)}</span>
                </span>
              )}
            </span>
          );
        })}
        {more > 0 && (
          <span className="pl-3 font-sans text-muted-foreground">
            {t("home.more", { count: more })}
          </span>
        )}
        <span className="text-code-punctuation">{"}"}</span>
      </span>
      {table.foreignKeys.length > 0 && (
        <span className="flex items-center gap-1 border-t px-3 py-1.5 text-xs text-muted-foreground">
          <Link2 aria-hidden className="size-3.5" />
          {t("home.relations", { count: table.foreignKeys.length })}
        </span>
      )}
    </button>
  );
}
