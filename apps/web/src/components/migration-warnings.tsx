import { Database, ScrollText, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { Job } from "#src/api/generated/api.schemas";
import { WARNING_TEXT } from "#src/components/checks-status";
import { type FoldGroup, FoldList } from "#src/components/fold-list";

type Warning = NonNullable<Job["warnings"]>[number];

/** What a migration of the merge may lose for good: its warning is a loss, not only a failure. */
const LOSSES = new Set(["drop_column", "drop_table", "drop_schema", "rows_deleted"]);
/** What the tool cannot read: the statement is written by hand, so it is read again by a person. */
const UNREAD = new Set(["hand_written", "migration_rewritten"]);

export const losesRows = (warnings: readonly Warning[]) =>
  warnings.some(({ kind }) => LOSSES.has(kind));

/**
 * What the migrations a merge brings may do to the rows of its target: a sentence, then the
 * changes by kind, as groups of lines (data deleted, SQL to read, rows that may fail).
 */
export function MigrationWarnings({
  warnings,
  target,
}: {
  warnings: readonly Warning[];
  target: string | undefined;
}) {
  const { t } = useTranslation(["requests", "common"]);
  const lost = losesRows(warnings);
  const line = (warning: Warning, alert = false) => ({
    alert,
    key: `${warning.path}:${warning.kind}:${warning.table}:${warning.column ?? ""}:${warning.constraint ?? ""}`,
    name: warning.column === undefined ? warning.table : `${warning.table}.${warning.column}`,
    code: true,
    note: WARNING_TEXT[warning.kind](warning.table, warning.constraint),
  });
  const groups: FoldGroup[] = [
    {
      id: "lost",
      label: t("warnings.groupLost"),
      icon: Trash2,
      color: "red",
      items: warnings.filter(({ kind }) => LOSSES.has(kind)).map((warning) => line(warning, true)),
    },
    {
      id: "sql",
      label: t("warnings.groupSql"),
      icon: ScrollText,
      color: "amber",
      items: warnings.filter(({ kind }) => UNREAD.has(kind)).map((warning) => line(warning)),
    },
    {
      id: "rows",
      label: t("warnings.groupRows"),
      icon: Database,
      color: "amber",
      items: warnings
        .filter(({ kind }) => !LOSSES.has(kind) && !UNREAD.has(kind))
        .map((warning) => line(warning)),
    },
  ];
  return (
    <>
      <p
        role={lost ? "alert" : undefined}
        className={lost ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
      >
        {t(lost ? "warnings.rowsLost" : "warnings.rows", { target })}
      </p>
      <FoldList groups={groups} />
    </>
  );
}
