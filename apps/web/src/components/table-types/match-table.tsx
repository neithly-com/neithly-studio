import { USERS_TYPE } from "@repo/element-index";
import { useTranslation } from "react-i18next";

import { ColumnPick, NewName } from "#src/components/table-types/column-fields";
import {
  type Asked,
  Kinds,
  Line,
  type MatchPlace,
  NeedRow,
} from "#src/components/table-types/match-row";
import { typeLabel } from "#src/components/table-types/table-types";
import { HeadCell } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { Input } from "#src/components/ui/input";
import { MultiCombobox } from "#src/components/ui/multi-combobox";
import { familyOf } from "#src/components/ui/type-badge";
import {
  identifies,
  type MatchedTable,
  type Matching,
  type NeedLine,
  type TargetOf,
  type Typed,
} from "#src/lib/data/table-matching";

/**
 * The widths of the columns, in the order of the titles: what is asked is frozen, the others are
 * as wide as their fields need and the answer takes the room that is left.
 */
const WIDTHS = {
  form: ["10rem", "8rem", "13rem", "9rem"],
  step: ["10rem", "8rem", "13rem"],
  known: ["10rem", "8rem", "13rem", "9rem"],
} as const;

/** The columns of a table that answer what is asked of it, a line per thing asked (ADR 0100). */
export function MatchTable({
  place,
  type,
  types,
  lines,
  table,
  typed,
  matching,
  targetOf,
  disabled = false,
  onChange,
}: {
  place: MatchPlace;
  type: Asked;
  /** Those a link can point at, for their names. */
  types: readonly Asked[];
  lines: readonly NeedLine[];
  /** None for a table to create. */
  table: MatchedTable | undefined;
  /** The table as it is matched in the project, when it has the type. */
  typed: Typed | undefined;
  matching: Matching;
  targetOf: TargetOf;
  disabled?: boolean;
  onChange: (matching: Matching) => void;
}) {
  const { t } = useTranslation("tableTypes");
  const words = { table: matching.table, type: typeLabel(type) };
  const heads = [
    t("heads.need"),
    t(matching.created ? "heads.newKind" : "heads.kind"),
    matching.created ? t("heads.newColumn") : t("heads.columnOf", words),
    ...(place === "form" ? [t("heads.askedBy")] : place === "known" ? [t("heads.usedBy")] : []),
  ];
  const ofType = <span className="text-xs text-muted-foreground">{t("ofType", words)}</span>;
  return (
    // In the window that adds an extension, the ground is that of the window, not of the page.
    <div className={place === "form" ? undefined : "[--table-bg:var(--popover)]"}>
      <TableFrame
        label={t("match", words)}
        regionLabel={t("matchScrollable", words)}
        room="content"
        firstWidth="10rem"
        minWidth="36rem"
      >
        <thead>
          <tr>
            {heads.map((head, index) => (
              <HeadCell key={head} frozen={index === 0} width={WIDTHS[place][index]}>
                {head}
              </HeadCell>
            ))}
          </tr>
        </thead>
        <tbody>
          {place !== "known" && (
            <Line
              name={t("identifier")}
              needed
              kinds={<Kinds of={matching.created ? ["uuid"] : ["uuid", "integer", "text"]} />}
              by={place === "form" ? ofType : undefined}
            >
              {table === undefined ? (
                // Every table the tool creates has its `id`.
                <Input
                  aria-label={t("identifier")}
                  className="font-mono"
                  readOnly
                  value={matching.id}
                />
              ) : (
                <ColumnPick
                  label={t("identifier")}
                  columns={table.columns}
                  able={identifies}
                  value={matching.id}
                  disabled={disabled}
                  onChange={(id) => onChange({ ...matching, id })}
                />
              )}
            </Line>
          )}
          {place !== "known" && type.type === USERS_TYPE && (
            <Line
              name={t("displayName")}
              kinds={<Kinds of={["text"]} />}
              by={place === "form" ? ofType : undefined}
            >
              {table === undefined ? (
                <NewName
                  label={t("displayName")}
                  value={matching.name[0] ?? ""}
                  optional
                  disabled={disabled}
                  onChange={(name) => onChange({ ...matching, name: name === "" ? [] : [name] })}
                />
              ) : (
                <MultiCombobox
                  aria-label={t("displayName")}
                  placeholder={t("chooseMany")}
                  mono
                  orderable
                  disabled={disabled}
                  value={matching.name}
                  options={table.columns
                    .filter((column) => familyOf(column.type) === "text" && !column.array)
                    .map(({ name }) => ({ value: name }))}
                  onValueChange={(name) => onChange({ ...matching, name })}
                />
              )}
            </Line>
          )}
          {lines.map((line) => (
            <NeedRow
              key={line.key}
              place={place}
              line={line}
              types={types}
              table={table}
              typed={typed}
              matching={matching}
              targetOf={targetOf}
              disabled={disabled}
              onAnswer={(answer) =>
                onChange({ ...matching, answers: { ...matching.answers, [line.key]: answer } })
              }
            />
          ))}
        </tbody>
      </TableFrame>
    </div>
  );
}
