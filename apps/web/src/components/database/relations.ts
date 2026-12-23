import type {
  AdminTablesTablesItem,
  AdminTablesTablesItemForeignKeysItemOnDelete,
} from "#src/api/generated/api.schemas";

// The relations of a table for the tab Données (gardening test of 2026-12-13, J9): a column that
// points at a row of another table is chosen among its rows, and shown by what names that row.

/**
 * The revision of the admin API that reads a page of rows by a list of values (`rows.in`), says
 * what deleting a row does to those that point at it (`tables.onDelete`), and adds rows by the
 * hundred (`rows.batch`).
 */
export const RELATIONS_REVISION = 15;

/** A text column of Postgres, which a person reads a row by. */
const TEXT = /^(?:text|citext|character varying|varchar|character|char)\b/;

/**
 * The names of columns that tell a row apart, the most telling first. Any other text may well be
 * the same for many rows (a status), so its row is named with the start of its key beside it.
 */
const NAMING = [
  /^(?:name|nom|full_?name|display_?name|title|titre|label|libelle)$/i,
  /_(?:name|title|label)$/i,
  /^(?:username|email|code|reference|ref|slug|number|numero|serial|serial_number)$/i,
];

/** How much of a key names a row beside a text: the first block of a uuid. */
const SHORT_KEY = 8;

const naming = (name: string) => NAMING.findIndex((pattern) => pattern.test(name));

/**
 * The column that names a row of a table to a person: among its columns of text that are not a
 * key, a list of values or a pointer to another table, the one whose name tells rows apart
 * (`nom` of the clients), else the first. None, and a row is named by its key.
 */
export function labelColumnOf(table: AdminTablesTablesItem) {
  const pointing = new Set(table.foreignKeys.flatMap((key) => key.columns));
  const texts = table.columns.filter(
    (column) =>
      TEXT.test(column.type) &&
      !column.primaryKey &&
      !pointing.has(column.name) &&
      (column.values ?? []).length === 0,
  );
  const ranked = texts
    .filter((column) => naming(column.name) >= 0)
    .toSorted((a, b) => naming(a.name) - naming(b.name));
  return (ranked[0] ?? texts[0])?.name;
}

/** Where a column points: the table, its column there, and what deleting that row does. */
export interface Relation {
  table: AdminTablesTablesItem;
  column: string;
  onDelete: AdminTablesTablesItemForeignKeysItemOnDelete | undefined;
}

/**
 * Where a column of `table` points, when it is alone in a foreign key to a table the code
 * declares: a key of several columns is entered column by column, as text.
 */
export function relationOf(
  tables: readonly AdminTablesTablesItem[],
  table: AdminTablesTablesItem,
  column: string,
): Relation | undefined {
  const key = table.foreignKeys.find(
    (item) => item.columns.length === 1 && item.columns[0] === column,
  );
  const target = key && tables.find((item) => item.name === key.table);
  if (!key || !target) return undefined;
  return { table: target, column: key.foreignColumns[0]!, onDelete: key.onDelete };
}

/**
 * What names a row: the text of its label column, else undefined (its key names it). A column
 * whose name does not tell rows apart has the start of the row's `key` before it.
 */
export function labelOf(row: Record<string, unknown>, label: string | undefined, key?: string) {
  const value = label === undefined ? undefined : row[label];
  if (typeof value !== "string" || value.trim() === "") return undefined;
  const id = key === undefined ? undefined : row[key];
  if (naming(label as string) >= 0 || (typeof id !== "string" && typeof id !== "number")) {
    return value;
  }
  return `${String(id).slice(0, SHORT_KEY)} · ${value}`;
}
