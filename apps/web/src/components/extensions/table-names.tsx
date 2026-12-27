import { Table2 } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import { TYPE_NAMES } from "#src/components/column-type";
import { CutText } from "#src/components/ui/cut-text";
import { Summary } from "#src/components/ui/disclosure";
import { Input } from "#src/components/ui/input";
import { wordsOf } from "#src/lib/data/type-words";
import { PLACE_COLOR } from "#src/lib/ui/appearance";
import { cn } from "#src/lib/utils";

/** What the person renamed of the tables, by the name the module gives them. */
export type Renames = Record<string, { name?: string; columns?: Record<string, string> }>;

/**
 * The tables it brings, each with its name in the database and its columns as inputs (R17): the
 * names are written into the files before they are added. The code of the module keeps its own names.
 */
export function TableNames({
  tables,
  renames,
  onRename,
}: {
  tables: ExtensionPreview["renamable"];
  renames: Renames;
  onRename: (renames: Renames) => void;
}) {
  const { t } = useTranslation("extensions");
  const change = (original: string, patch: Renames[string]) =>
    onRename({ ...renames, [original]: { ...renames[original], ...patch } });
  const form = (table: ExtensionPreview["renamable"][number]) => (
    <NamesForm
      table={table}
      rename={renames[table.original]}
      onChange={(patch) => change(table.original, patch)}
    />
  );
  // One table is its form; several are folded, the first open, so that a long list stays short.
  const [only] = tables;
  return (
    <div className="flex flex-col gap-3">
      {only && tables.length === 1 ? (
        form(only)
      ) : (
        <ul className="flex flex-col gap-2">
          {tables.map((table, index) => (
            <li key={table.original}>
              <details className="group rounded-lg border" open={index === 0}>
                <Summary className="items-center px-3 py-2 text-sm">
                  <Table2 aria-hidden className={cn("size-4 shrink-0", PLACE_COLOR.green.text)} />
                  <span className="font-mono text-xs font-medium">{table.name}</span>
                  <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                    {t("add.columns", { count: table.columns.length })}
                  </span>
                </Summary>
                <div className="border-t p-3">{form(table)}</div>
              </details>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted-foreground">{t("add.tablesHint")}</p>
    </div>
  );
}

/** The name of a table and, column by column, the name each has in the database. */
function NamesForm({
  table,
  rename,
  onChange,
}: {
  table: ExtensionPreview["renamable"][number];
  rename: Renames[string] | undefined;
  onChange: (patch: Renames[string]) => void;
}) {
  const { t } = useTranslation("extensions");
  const id = useId();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-name`} className="text-sm">
          {t("add.tableName")}
        </label>
        <Input
          id={`${id}-name`}
          value={rename?.name ?? table.name}
          autoComplete="off"
          spellCheck={false}
          className="font-mono"
          onChange={(event) => onChange({ name: event.target.value })}
        />
      </div>
      <div className="overflow-hidden rounded-lg border">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="px-3 py-1.5 font-normal">{t("add.columnKey")}</th>
              <th className="px-3 py-1.5 font-normal">{t("add.columnType")}</th>
              <th className="px-3 py-1.5 font-normal">{t("add.columnName")}</th>
            </tr>
          </thead>
          <tbody>
            {table.columns.map((column) => (
              <tr key={column.key} className="border-t">
                <td className="w-2/5 px-3 py-1.5 font-mono text-xs">
                  <CutText as="span" className="block truncate" title={column.key}>
                    {column.key}
                  </CutText>
                </td>
                <td className="w-1/5 px-3 py-1.5 font-mono text-xs text-status-completed">
                  {typeWords(column.type)}
                </td>
                <td className="px-3 py-1.5">
                  <Input
                    aria-label={column.key}
                    value={rename?.columns?.[column.key] ?? column.name}
                    autoComplete="off"
                    spellCheck={false}
                    className="h-7 font-mono"
                    onChange={(event) =>
                      onChange({
                        columns: { ...rename?.columns, [column.key]: event.target.value },
                      })
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The type of a column in words: the function of Drizzle that types it, as « Nouvelle table » says it. */
export function typeWords(type: string) {
  const named = TYPE_NAMES[type];
  return named === undefined ? type : wordsOf(named);
}
