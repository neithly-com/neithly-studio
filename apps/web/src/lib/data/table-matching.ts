import {
  holds,
  type IndexedTable,
  isSqlName,
  type TableColumn,
  USERS_TYPE,
} from "@repo/element-index";

import type {
  AddProjectExtensionBodyTableTypesItem,
  TableTypesTypesItem,
} from "#src/api/generated/api.schemas";
import { familyOf } from "#src/components/ui/type-badge";

// A table matched to what the extensions ask of it (ADR 0100), as the form of a table and the window
// that adds an extension both draw it: a line per thing asked, and the column that answers it.

export type Need = TableTypesTypesItem["asked"][number]["columns"][number];
type Extension = TableTypesTypesItem["asked"][number]["extension"];

/** What is read of a table to match it: of the form, or of the index of the branch. */
export type MatchedTable = Pick<IndexedTable, "name" | "columns">;

/** One thing asked, by one extension or by several that ask the same. */
export interface NeedLine {
  key: string;
  need: Need;
  extensions: Extension[];
}

/** A column of the table, a new one, none for an optional one; undefined while nothing is chosen. */
export type Answer = { column: string } | { create: string } | null | undefined;

export interface Matching {
  /** Its name in the database: that of a table to create when `created`. */
  table: string;
  created: boolean;
  id: string | undefined;
  /** The columns of the display name of a person, in order. */
  name: string[];
  /** By the key of the line. */
  answers: Readonly<Record<string, Answer>>;
}

/** The column of the identifier of what a link points at. */
export type TargetOf = (type: string) => TableColumn | undefined;

export type Typed = TableTypesTypesItem["tables"][number];
export type OfType = Pick<TableTypesTypesItem, "type" | "asked">;

/**
 * What a type is asked for, line by line. The same thing asked by two extensions is one line, unless
 * `typed`, the table as it is matched, answers each with a column of its own.
 */
export function linesOf({ asked }: OfType, typed?: Typed): NeedLine[] {
  const lines = new Map<string, NeedLine>();
  for (const { extension, columns } of asked) {
    for (const need of columns) {
      const column = typed?.columns[extension.key]?.[need.name] ?? "";
      const key = [need.name, need.kind, need.to ?? "", column].join("|");
      const line = lines.get(key);
      if (line) {
        line.extensions.push(extension);
        // Asked by one that cannot do without it, it is needed.
        if (!need.optional) line.need = { ...line.need, optional: false };
      } else lines.set(key, { key, need, extensions: [extension] });
    }
  }
  return [...lines.values()];
}

export const fits = (column: TableColumn, need: Need, targetOf: TargetOf) =>
  holds(column, need, need.to === undefined ? undefined : targetOf(need.to));

/** The column that answers the same thing for another extension, or has its name, and cannot hold it. */
export function unfitFor(
  { need }: NeedLine,
  { table, typed, targetOf }: Pick<Start, "table" | "typed" | "targetOf">,
) {
  const shared = Object.values(typed?.columns ?? {}).map((columns) => columns[need.name]);
  return table.columns.find(
    (column) =>
      (shared.includes(column.name) || column.name === need.name) && !fits(column, need, targetOf),
  );
}

/** Whether a column can name each row of its table: what an extension points at a row by. */
export const identifies = (column: TableColumn) =>
  (column.primaryKey === true || (column.unique === true && !column.ignoreCase)) &&
  ["uuid", "number", "text"].includes(familyOf(column.type));

/** The name of a new column: that of what is asked, as a database writes it, unless it is taken. */
export function newNameOf(need: Need, columns: readonly TableColumn[]) {
  const link = need.kind === "link" && !/id$/i.test(need.name) ? `${need.name}Id` : need.name;
  const base = link.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
  const taken = new Set(columns.map(({ name }) => name));
  let name = base;
  for (let number = 2; taken.has(name); number += 1) name = `${base}_${number}`;
  return name;
}

interface Start {
  table: MatchedTable;
  lines: readonly NeedLine[];
  /** The table as it is matched, when it has the type. */
  typed: Typed | undefined;
  targetOf: TargetOf;
  adds: boolean;
}

/**
 * What answers a line before the person chooses: said on the screen, and changed there. `adds` when
 * nothing is written before they have read it: a column that is missing is then offered as a new one.
 */
function startOf(
  line: NeedLine,
  start: Pick<Start, "table" | "typed" | "targetOf" | "adds">,
): Answer {
  const { need } = line;
  const { table, typed, targetOf, adds } = start;
  const able = table.columns.filter((column) => fits(column, need, targetOf));
  // The column another extension uses for the same thing, else the one of that name.
  const shared = Object.values(typed?.columns ?? {}).map((columns) => columns[need.name]);
  const known = able.find(({ name }) => shared.includes(name) || name === need.name);
  if (known) return { column: known.name };
  // The column one would expect is of another kind: another one that fits by chance is no better.
  if (adds && (able.length === 0 || unfitFor(line, start)))
    return { create: newNameOf(need, table.columns) };
  return need.optional ? null : undefined;
}

/** A table as it is matched, or as it would start to be. */
export function matchingOf({ lines, ...start }: Start): Matching {
  const { table, typed } = start;
  const answerOf = (line: NeedLine): Answer => {
    const columns = line.extensions.flatMap(({ key }) => {
      const own = typed?.columns[key];
      return own ? [own] : [];
    });
    const [column] = columns.flatMap((own) => own[line.need.name] ?? []);
    if (column !== undefined) return { column };
    // Matched already, and answered by nothing: that is what was chosen.
    if (columns.length > 0 && line.need.optional) return null;
    return startOf(line, start);
  };
  return {
    table: table.name ?? "",
    created: false,
    id: typed?.id ?? table.columns.find((column) => column.primaryKey)?.name,
    name: typed?.name ?? [],
    answers: Object.fromEntries(lines.map((line) => [line.key, answerOf(line)])),
  };
}

/** A table to create: a column for each thing asked. */
export const createdMatching = (
  name: string,
  lines: readonly NeedLine[],
  personName: readonly string[],
): Matching => ({
  table: name,
  created: true,
  id: "id",
  name: [...personName],
  answers: Object.fromEntries(
    lines.map((line) => [line.key, { create: newNameOf(line.need, []) }]),
  ),
});

const answered = (answer: Answer, optional: boolean) =>
  answer ? !("create" in answer) || isSqlName(answer.create) : answer === null && optional;

/** Whether everything needed is answered: what can be sent. */
export const isComplete = (matching: Matching, lines: readonly NeedLine[]) =>
  matching.id !== undefined &&
  (!matching.created || [matching.table, ...matching.name].every(isSqlName)) &&
  lines.every(({ key, need }) => answered(matching.answers[key], need.optional));

/** The matching as the API takes it. `own` leaves out what the type itself says, which stays. */
export function matchOf(
  type: string,
  matching: Matching,
  lines: readonly NeedLine[],
  { own = true }: { own?: boolean } = {},
): AddProjectExtensionBodyTableTypesItem {
  const columns: Record<string, Record<string, NonNullable<Answer> | null>> = {};
  for (const { key, need, extensions } of lines) {
    const answer = matching.answers[key];
    if (answer === undefined) continue;
    for (const extension of extensions) (columns[extension.key] ??= {})[need.name] = answer;
  }
  return {
    type,
    table: matching.created ? { create: matching.table } : { name: matching.table },
    ...(own && !matching.created && matching.id !== undefined ? { id: matching.id } : {}),
    ...(own && type === USERS_TYPE ? { name: matching.name } : {}),
    columns,
  };
}
