import { Fragment } from "react";
import { useTranslation } from "react-i18next";

import { FixBlockerRow } from "#src/components/migration-fix/fix-blocker-row";
import { type Choice, type ColumnBlocker, keyOf } from "#src/components/migration-fix/fix-choices";
import { HeadCell } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import type { EnvironmentPlace } from "#src/lib/links";

/** The widths of the columns, left to the problem, which takes the room that is left. */
const WIDTHS = { first: "12rem", action: "14rem", value: "15rem", minimum: "56rem" } as const;

/**
 * The columns Dev would refuse, grouped by table, in a table of the common base: a row each, with
 * the choice to make. A line per table, over its columns, says how many rows the table holds.
 */
export function FixBlockerTable({
  tables,
  place,
  disabled,
  choiceOf,
  onChange,
}: {
  tables: ReadonlyMap<string, ColumnBlocker[]>;
  place: EnvironmentPlace;
  disabled: boolean;
  choiceOf: (blocker: ColumnBlocker) => Choice;
  onChange: (blocker: ColumnBlocker, next: Partial<Choice>) => void;
}) {
  const { t } = useTranslation("fixMigration");
  return (
    <TableFrame
      label={t("tableLabel")}
      room="content"
      firstWidth={WIDTHS.first}
      minWidth={WIDTHS.minimum}
    >
      <thead>
        <tr>
          <HeadCell frozen>{t("columns.column")}</HeadCell>
          <HeadCell>{t("columns.problem")}</HeadCell>
          <HeadCell width={WIDTHS.action}>{t("columns.action")}</HeadCell>
          <HeadCell width={WIDTHS.value}>{t("columns.value")}</HeadCell>
        </tr>
      </thead>
      <tbody>
        {[...tables].map(([table, rows]) => (
          <Fragment key={table}>
            <tr>
              <HeadCell
                scope="colgroup"
                colSpan={4}
                className="bg-muted py-1.5 align-middle text-xs"
              >
                <span className="font-mono font-semibold text-foreground">{table}</span>
                {" · "}
                {t("tableRows", { count: rows[0]?.tableRows ?? 0 })}
              </HeadCell>
            </tr>
            {rows.map((blocker) => (
              <FixBlockerRow
                key={keyOf(blocker)}
                blocker={blocker}
                choice={choiceOf(blocker)}
                place={place}
                disabled={disabled}
                onChange={(next) => onChange(blocker, next)}
              />
            ))}
          </Fragment>
        ))}
      </tbody>
    </TableFrame>
  );
}
