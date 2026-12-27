import { useTranslation } from "react-i18next";

import type { Job } from "#src/api/generated/api.schemas";
import { WARNING_TEXT } from "#src/components/checks-status";
import { Consequence } from "#src/components/confirmation";

type Warning = NonNullable<Job["warnings"]>[number];

/** What a migration of the merge may lose for good: its warning is a loss, not only a failure. */
const LOSSES = new Set(["drop_column", "drop_table", "drop_schema", "rows_deleted"]);

export const losesRows = (warnings: readonly Warning[]) =>
  warnings.some(({ kind }) => LOSSES.has(kind));

/** What the migrations a merge brings may do to the rows of its target, in a block of its dialog. */
export function MigrationWarnings({
  warnings,
  target,
}: {
  warnings: readonly Warning[];
  target: string | undefined;
}) {
  const { t } = useTranslation(["requests", "common"]);
  const lost = losesRows(warnings);
  return (
    <Consequence
      tone={lost ? "lost" : "warning"}
      alert={lost}
      title={t(lost ? "warnings.rowsLost" : "warnings.rows", { target })}
      listLabel={t("warnings.rowsList")}
    >
      {warnings.map((warning) => (
        <span
          key={`${warning.path}:${warning.kind}:${warning.table}:${warning.column ?? ""}:${warning.constraint ?? ""}`}
        >
          <code className="font-mono">
            {warning.column === undefined ? warning.table : `${warning.table}.${warning.column}`}
          </code>
          {t("common:afterLabel", {
            text: WARNING_TEXT[warning.kind](warning.table, warning.constraint),
          })}
        </span>
      ))}
    </Consequence>
  );
}
