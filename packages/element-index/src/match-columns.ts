import { isSqlName, type NewColumn, type NewColumnType, tableReferenceOf } from "./create-elements";
import { Refusal } from "./edit-writer";
import { type Project, typedTableIn, Unmatched } from "./matched-project";
import type { IndexedTable, TableColumn } from "./types";

// Whether a column of the project answers what an extension asks (ADR 0100), and a new one when none does.

/** A column an extension asks for, as its plan says it (`TableNeed` of `@repo/extensions`). */
export interface AskedColumn {
  name: string;
  label: string;
  kind: string;
  to?: string | undefined;
  optional?: true | undefined;
  unique?: true | undefined;
  ignoreCase?: true | undefined;
}

const TEXTS: readonly string[] = ["text", "varchar", "char"];
/** The kinds of data an answer may have, by the function of Drizzle, and how a new column is written. */
const KINDS: Record<string, { type: NewColumnType; accepts: readonly string[] }> = {
  text: { type: "string", accepts: TEXTS },
  varchar: { type: "string", accepts: TEXTS },
  integer: { type: "int", accepts: ["integer", "smallint", "serial", "smallserial"] },
  numeric: { type: "decimal", accepts: ["numeric"] },
  doublePrecision: { type: "number", accepts: ["doublePrecision", "real"] },
  boolean: { type: "boolean", accepts: ["boolean"] },
  uuid: { type: "uuid", accepts: ["uuid"] },
  date: { type: "date", accepts: ["date"] },
  timestamp: { type: "datetime", accepts: ["timestamp"] },
};

/** The type of a column that holds the identifiers of another: a serial fills itself, what points at it does not. */
const POINTED: Record<string, string> = {
  serial: "integer",
  smallserial: "smallint",
  bigserial: "bigint",
};
export const pointed = (type: string) => POINTED[type] ?? type;
/** The texts hold each other's values whatever their length. */
const family = (type: string) => (TEXTS.includes(type) ? "text" : pointed(type));

/** The tables given a type by this change, by their type: the links of one may point at another. */
export type Given = Map<string, { table: string; id: string }>;

/** The table a link points at, with the column of its identifier. */
export function targetOf(project: Project, type: string, given: Given) {
  const now = given.get(type);
  if (now) {
    const table = project.byName(now.table);
    const id = table?.columns.find((column) => column.name === now.id);
    return table && id ? { table, id } : undefined;
  }
  const typed = project.types()?.find((each) => each.type === type);
  const table = typed && typedTableIn(project, typed);
  const id = table?.columns.find((column) => column.name === typed?.id);
  return table && id ? { table, id } : undefined;
}

/** Whether the foreign keys of `from` lead to `to`, by however many tables. */
function leadsTo(project: Project, from: string, to: string) {
  const tables = project.tables();
  const seen = new Set<string>();
  const next = [from];
  for (let name = next.pop(); name !== undefined; name = next.pop()) {
    if (name === to) return true;
    if (seen.has(name)) continue;
    seen.add(name);
    const table = tables.find((each) => each.declaredAs === name);
    next.push(...(table?.columns ?? []).flatMap(({ references }) => references?.table ?? []));
  }
  return false;
}

/** Whether a column of the project holds what is asked. */
export function holds(
  column: TableColumn,
  asked: Pick<AskedColumn, "kind">,
  id: TableColumn | undefined,
) {
  if (column.array) return false;
  if (asked.kind === "link") return id !== undefined && family(column.type) === family(id.type);
  // `mode` changes what the code reads: a text for a date, a number for an amount.
  return KINDS[asked.kind]?.accepts.includes(column.type) === true && column.mode === undefined;
}

export function newColumn(
  project: Project,
  table: IndexedTable & { place: number; name: string; declaredAs: string },
  name: string,
  asked: AskedColumn,
  target: ReturnType<typeof targetOf>,
) {
  const refused = (reason: string) =>
    new Unmatched({ code: "columnNotAdded", column: name, table: table.name, reason });
  // Optional whatever is asked: the rows the table has already would refuse the migration.
  const column: NewColumn = { name, type: "string", optional: true };
  if (asked.kind === "link") {
    const references =
      target && target.id.name === "id" ? tableReferenceOf(target.table) : undefined;
    if (!references) throw refused("write it in the code, with its foreign key");
    const loops = leadsTo(project, references.declaredAs, table.declaredAs);
    column.type = "relation";
    column.references = loops ? { ...references, loops } : references;
    column.onDelete = "set null";
  } else column.type = KINDS[asked.kind]?.type ?? "string";
  if (asked.unique) column.unique = true;
  if (asked.ignoreCase) column.ignoreCase = true;
  if (!isSqlName(name)) throw refused("a name is made of lowercase letters, digits and _");
  try {
    project.edit(table.path, { kind: "column-add", table: table.place, column });
  } catch (error) {
    if (error instanceof Refusal) throw refused(error.message);
    throw error;
  }
}

/** Makes a column that names one row unique, as the extension asks to find it by. */
export function makeUnique(
  project: Project,
  table: IndexedTable & { place: number },
  column: TableColumn,
  asked: AskedColumn,
) {
  if (!asked.unique || column.primaryKey) return;
  if (asked.ignoreCase) {
    if (column.unique && column.ignoreCase) return;
    // Beside the uniqueness it may have, which the code of the project may rely on (`onConflict`).
    const index = { kind: "unique" as const, columns: [column.name], ignoreCase: true };
    const has = (table.indexes ?? []).some(
      (each) => each.ignoreCase && each.columns.join() === column.name && each.kind === "unique",
    );
    if (!has) project.edit(table.path, { kind: "index-add", table: table.place, index });
  } else if (!column.unique || column.ignoreCase) {
    const edit = { table: table.place, column: column.name, unique: true };
    if (column.ignoreCase) {
      project.edit(table.path, {
        kind: "index-add",
        table: table.place,
        index: { kind: "unique", columns: [column.name] },
      });
    } else project.edit(table.path, { kind: "column-unique", ...edit });
  }
}
