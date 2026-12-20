import { Link2, Table2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { AdminTablesTablesItem } from "#src/api/generated/api.schemas";
import { Input } from "#src/components/ui/input";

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
 * project that has many (CO-7). A card opens the rows of its table.
 */
export function TablesHome({
  tables,
  onOpen,
}: {
  tables: readonly AdminTablesTablesItem[];
  onOpen: (table: string) => void;
}) {
  const { t } = useTranslation("database");
  const [typed, setTyped] = useState("");
  const shown = tables.filter((table) => answers(table, typed));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          aria-label={t("home.search")}
          placeholder={t("home.search")}
          maxLength={200}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          className="h-7 min-w-48 flex-1 text-sm"
        />
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("home.noMatch")}</p>
      ) : (
        <ul aria-label={t("home.tables")} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((table) => (
            <li key={table.name}>
              <button
                type="button"
                onClick={() => onOpen(table.name)}
                className="hit-area flex h-full w-full flex-col gap-1 rounded-xl border bg-card px-3 py-2.5 text-left outline-none hover:border-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="flex items-center gap-2">
                  <Table2 aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 font-mono text-sm font-medium [overflow-wrap:anywhere]">
                    {table.name}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {t("home.columns", { count: table.columns.length })}
                  {table.primaryKey.length > 0 &&
                    ` · ${t("home.key", { names: table.primaryKey.join(", ") })}`}
                </span>
                {table.foreignKeys.length > 0 && (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Link2 aria-hidden className="size-3.5" />
                    {t("home.relations", { count: table.foreignKeys.length })}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
