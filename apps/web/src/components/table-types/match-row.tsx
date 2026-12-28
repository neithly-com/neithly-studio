import type { TableColumn } from "@repo/element-index";
import type { ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";

import type { TableTypesTypesItem } from "#src/api/generated/api.schemas";
import { ExtensionTag } from "#src/components/extensions/extension-tag";
import { ColumnPick, NewName } from "#src/components/table-types/column-fields";
import {
  extensionIdOf,
  kindWords,
  needLabel,
  typeLabel,
} from "#src/components/table-types/table-types";
import { Cell, RowHead } from "#src/components/table/cells";
import { familyOf, TypeBadge } from "#src/components/ui/type-badge";
import {
  type Answer,
  createdNames,
  fits,
  type MatchedTable,
  type Matching,
  type Need,
  type NeedLine,
  newNameOf,
  type TargetOf,
  type Typed,
  unfitFor,
} from "#src/lib/data/table-matching";

/**
 * Where a table is matched. `form`: in the form of the table, with who asks. `step`: in the window
 * that adds an extension. `known`: there too, for a table that has the type already: only what is
 * new is asked.
 */
export type MatchPlace = "form" | "step" | "known";

export type Asked = Pick<TableTypesTypesItem, "type" | "label" | "labels">;

/** A line of the table: what is asked, its kind, the field that answers, and who asks. */
export function Line({
  name,
  needed = false,
  kinds,
  by,
  note,
  children,
}: {
  name: string;
  needed?: boolean;
  kinds: ReactNode;
  by?: ReactNode;
  note?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation("tableTypes");
  // The words line up with the field, also when a note under it makes the line taller.
  const words = "flex min-h-7.5 flex-wrap items-center gap-x-2 gap-y-0.5";
  return (
    <tr>
      <RowHead className="py-1.5 align-top">
        <span className={words}>
          {name}{" "}
          <span className="shrink-0 rounded border px-1.5 text-[11px] leading-4 text-muted-foreground">
            {needed ? t("needed") : t("optional")}
          </span>
        </span>
      </RowHead>
      <Cell className="py-1.5 align-top">
        <span className={words}>{kinds}</span>
      </Cell>
      <Cell className="py-1.5 align-top">
        {children}
        {note !== undefined && (
          <p className="pt-1.5 pb-0.5 text-xs text-muted-foreground">{note}</p>
        )}
      </Cell>
      {by !== undefined && (
        <Cell className="py-1.5 align-top">
          <span className={words}>{by}</span>
        </Cell>
      )}
    </tr>
  );
}

export const Kinds = ({ of }: { of: readonly string[] }) =>
  of.map((kind) => (
    <TypeBadge key={kind} type={kindWords(kind)} family={familyOf(kind)} className="text-xs" />
  ));

export function NeedRow({
  place,
  line,
  types,
  table,
  typed,
  matching,
  targetOf,
  disabled,
  onAnswer,
}: {
  place: MatchPlace;
  line: NeedLine;
  types: readonly Asked[];
  table: MatchedTable | undefined;
  typed: Typed | undefined;
  matching: Matching;
  targetOf: TargetOf;
  disabled: boolean;
  onAnswer: (answer: Answer) => void;
}) {
  const { t } = useTranslation("tableTypes");
  const { need, extensions } = line;
  const answer = matching.answers[line.key];
  const created = answer && "create" in answer ? answer.create : undefined;
  const unfit =
    table && created !== undefined ? unfitFor(line, { table, typed, targetOf }) : undefined;
  const code = { code: <code className="font-mono" /> };
  return (
    <Line
      name={needLabel(need)}
      needed={!need.optional}
      kinds={<NeedKind need={need} types={types} target={targetOf(need.to ?? "")} />}
      by={
        place === "form" ? (
          extensions.map(({ key }) => <ExtensionTag key={key} id={extensionIdOf(key)} />)
        ) : place === "known" ? (
          <UsedBy typed={typed} column={answer && "column" in answer ? answer.column : undefined} />
        ) : undefined
      }
      note={
        created === undefined || !table ? undefined : (
          <>
            <Trans t={t} i18nKey="created" values={{ table: matching.table }} components={code} />
            {unfit && (
              <>
                {" "}
                <Trans
                  t={t}
                  i18nKey="unfit"
                  values={{
                    column: unfit.name,
                    kind: kindWords(unfit.type),
                    extension: extensions[0]?.name ?? "",
                    asked: kindWords(need.kind === "link" ? "relation" : need.kind),
                  }}
                  components={code}
                />
              </>
            )}
          </>
        )
      }
    >
      {table === undefined ? (
        <NewName
          label={needLabel(need)}
          value={created ?? ""}
          optional={need.optional}
          disabled={disabled}
          onChange={(name) => onAnswer(name === "" && need.optional ? null : { create: name })}
        />
      ) : (
        <ColumnPick
          label={needLabel(need)}
          columns={table.columns}
          able={(column) => fits(column, need, targetOf)}
          value={answer === null ? "" : answer && "column" in answer ? answer.column : created}
          creates={newNameOf(need, [
            ...table.columns.map((column) => column.name),
            ...createdNames(matching.answers, line.key),
          ])}
          optional={need.optional}
          disabled={disabled}
          onChange={(name) =>
            onAnswer(
              name === ""
                ? null
                : table.columns.some((column) => column.name === name)
                  ? { column: name }
                  : { create: name },
            )
          }
        />
      )}
    </Line>
  );
}

/** The kind of what is asked; for a link, that of the identifier, and whose row it is. */
function NeedKind({
  need,
  types,
  target,
}: {
  need: Need;
  types: readonly Asked[];
  target: TableColumn | undefined;
}) {
  const { t } = useTranslation("tableTypes");
  if (need.kind !== "link") return <Kinds of={[need.kind]} />;
  const to = types.find(({ type }) => type === need.to);
  return (
    <>
      <Kinds of={[target?.type ?? "relation"]} />
      {to && (
        <span className="text-xs text-muted-foreground">{t("rowOf", { type: typeLabel(to) })}</span>
      )}
    </>
  );
}

/** The extensions that use a column of the table already. */
function UsedBy({ typed, column }: { typed: Typed | undefined; column: string | undefined }) {
  const { t } = useTranslation("tableTypes");
  const keys = Object.entries(typed?.columns ?? {}).flatMap(([key, columns]) =>
    column !== undefined && Object.values(columns).includes(column) ? [key] : [],
  );
  if (keys.length === 0) {
    return <span className="text-xs text-muted-foreground">{t("usedByNone")}</span>;
  }
  return keys.map((key) => <ExtensionTag key={key} id={extensionIdOf(key)} />);
}
