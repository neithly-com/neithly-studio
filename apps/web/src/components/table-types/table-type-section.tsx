import type { IndexedTable } from "@repo/element-index";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { SetTableTypeBody, TableTypesTypesItem } from "#src/api/generated/api.schemas";
import { FormError } from "#src/components/form";
import { LeaveTypeDialog } from "#src/components/table-types/leave-type-dialog";
import { MatchTable } from "#src/components/table-types/match-table";
import { targetsIn, typeLabel } from "#src/components/table-types/table-types";
import { Combobox, type ComboboxOption } from "#src/components/ui/combobox";
import {
  isComplete,
  linesOf,
  type MatchedTable,
  type Matching,
  matchingOf,
  matchOf,
} from "#src/lib/data/table-matching";

export type SetType = (change: Omit<SetTableTypeBody, "branch">) => Promise<string | undefined>;

interface Choice {
  type: TableTypesTypesItem;
  matching: Matching;
}

/**
 * What a table is for, in its form (ADR 0100): the type picked, and the column that answers each
 * thing asked. A choice is saved as soon as everything needed has its column, as the rest of the form
 * is; until then it stays here.
 */
export function TableTypeSection({
  table,
  tables,
  types,
  disabled,
  onSet,
}: {
  table: IndexedTable & { name: string };
  /** Those of the project, for the kind of the identifier a link points at. */
  tables: readonly MatchedTable[];
  types: readonly TableTypesTypesItem[];
  disabled: boolean;
  /** Writes the change: why not, or nothing. */
  onSet: SetType;
}) {
  const { t } = useTranslation("tableTypes");
  const id = useId();
  const [error, setError] = useState<string>();
  const [chosen, setChosen] = useState<Choice>();
  const [leaving, setLeaving] = useState<{ to: TableTypesTypesItem | undefined }>();
  const typedAs = (type: TableTypesTypesItem) =>
    type.tables.find((each) => each.table === table.name);
  const written = types.find((type) => typedAs(type) !== undefined);

  const targetOf = (own: string | undefined) =>
    targetsIn(tables, types, { self: { table: table.name, created: false, id: own } });
  const startOf = (type: TableTypesTypesItem): Choice => {
    const typed = typedAs(type);
    const key = typed?.id ?? table.columns.find((column) => column.primaryKey)?.name;
    return {
      type,
      matching: matchingOf({
        table,
        lines: linesOf(type, typed),
        typed,
        targetOf: targetOf(key),
        // Nothing asks before it is saved here: a new column is one the person picked.
        adds: false,
      }),
    };
  };
  const shown = chosen ?? (written && startOf(written));

  // One change after the other: the last one chosen is the one that stays.
  const turn = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef<Choice>(undefined);
  // The type the table has once the changes under way are written, which `types` says later.
  const has = useRef<string>(undefined);
  const underWay = useRef(0);
  const save = (choice: Choice | undefined) => {
    setError(undefined);
    setChosen(choice);
    latest.current = choice;
    if (choice && !isComplete(choice.matching, linesOf(choice.type, typedAs(choice.type)))) return;
    if (underWay.current === 0) has.current = written?.type;
    underWay.current += 1;
    const run = async () => {
      if (latest.current !== choice) return;
      const leaves =
        has.current !== undefined && has.current !== choice?.type.type
          ? { type: has.current, table: table.name }
          : undefined;
      if (!leaves && !choice) return;
      const refused = await onSet({
        ...(leaves ? { leaves } : {}),
        ...(choice
          ? {
              match: matchOf(
                choice.type.type,
                choice.matching,
                linesOf(choice.type, typedAs(choice.type)),
              ),
            }
          : {}),
      });
      if (refused === undefined) has.current = choice?.type.type;
      if (latest.current !== choice) return;
      setError(refused);
      // Refused, what was chosen stays, to be corrected.
      if (refused === undefined) setChosen(undefined);
    };
    turn.current = turn.current.then(run).finally(() => {
      underWay.current -= 1;
    });
  };
  const pick = (value: string) => {
    if (value === (shown?.type.type ?? "")) return;
    const to = types.find(({ type }) => type === value);
    if (written && written.type !== value && written.asked.length > 0) setLeaving({ to });
    else save(to && startOf(to));
  };

  // No extension offers a type, and the table has none: a menu that only says « Aucun ».
  if (types.length === 0 && shown === undefined) return null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label htmlFor={id}>{t("type")}</label>
        <Combobox
          id={id}
          wrapperClassName="w-64"
          disabled={disabled}
          value={shown?.type.type ?? ""}
          options={[{ value: "", label: t("none") }, ...types.map(optionOf(table.name, t))]}
          onValueChange={pick}
        />
      </div>
      {shown && (
        <MatchTable
          place="form"
          type={shown.type}
          types={types}
          lines={linesOf(shown.type, typedAs(shown.type))}
          table={table}
          typed={typedAs(shown.type)}
          matching={shown.matching}
          targetOf={targetOf(shown.matching.id)}
          disabled={disabled}
          onChange={(matching) => save({ type: shown.type, matching })}
        />
      )}
      {error !== undefined && <FormError message={error} />}
      {written && (
        <LeaveTypeDialog
          type={written}
          table={table.name}
          changes={leaving?.to !== undefined}
          open={leaving !== undefined}
          onOpenChange={(open) => !open && setLeaving(undefined)}
          onLeave={() => save(leaving?.to && startOf(leaving.to))}
        />
      )}
    </section>
  );
}

/** A type in the list, under who brings it, greyed out when another table has it. */
const optionOf =
  (table: string, t: ReturnType<typeof useTranslation<"tableTypes">>["t"]) =>
  (type: TableTypesTypesItem): ComboboxOption => {
    const other = type.unique ? type.tables.find((each) => each.table !== table) : undefined;
    return {
      value: type.type,
      label: typeLabel(type),
      group: type.extension ? t("fromExtension", { name: type.extension.name }) : t("fromTool"),
      ...(other ? { hint: t("taken", { table: other.table }), disabled: true } : {}),
    };
  };
