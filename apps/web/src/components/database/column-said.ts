import type {
  AdminTablesTablesItem,
  AdminTablesTablesItemColumnsItem,
} from "#src/api/generated/api.schemas";
import { i18n } from "#src/i18n/i18n";
import { MAX_WIDTH } from "#src/lib/data/table-layout";

const TIME = /^(timestamp|date|time)/;

/** The width a column starts at, by what its type writes. */
function typeWidth(type: string, phone: boolean) {
  // A uuid of 36 characters took a whole phone and pushed the name and the e-mail out of the
  // frame (S2, campaign 3): short there, its full value in the title of the cell.
  if (type === "uuid") return phone ? 120 : 300;
  if (TIME.test(type)) return 220;
  if (/^(integer|smallint|bigint|real|double|numeric|boolean)/.test(type)) return 110;
  if (/^jsonb?$/.test(type)) return 260;
  return 180;
}

/**
 * The width a column starts at: what its type writes, and at least its name on one line beside
 * the button of its menu (`taux_horaire` was cut at 110 px, gardening test of 2026-12-13). A
 * character of the monospace font of 12 px is 7.2 px wide; the padding, the gap and the button
 * take 64.
 */
export function widthOf(column: AdminTablesTablesItemColumnsItem, phone: boolean) {
  return Math.min(
    MAX_WIDTH,
    Math.max(typeWidth(column.type, phone), Math.ceil(column.name.length * 7.3) + 64),
  );
}

/** The way a column is sorted, said under its name: a date, recent first; else up or down. */
export function orderSaid(type: string, order: "asc" | "desc") {
  return i18n.t(`database:order.${TIME.test(type) ? "time" : "value"}.${order}`);
}

/** What a column is besides its type, under its name: its key. */
function columnNotes(table: AdminTablesTablesItem, column: AdminTablesTablesItemColumnsItem) {
  const key = table.foreignKeys.find((item) => item.columns.includes(column.name));
  const parts: string[] = [];
  if (table.primaryKey.includes(column.name)) parts.push(i18n.t("database:primaryKey"));
  if (key) {
    const index = key.columns.indexOf(column.name);
    parts.push(`→ ${key.table}.${key.foreignColumns[index]}`);
  }
  return parts;
}

/** What a column is, said in words: its type, its key. */
export function columnSaid(table: AdminTablesTablesItem, column: AdminTablesTablesItemColumnsItem) {
  return [column.type, ...columnNotes(table, column)].join(" · ");
}

/**
 * The width of a column. The first (the frozen key) starts at 144 px, as sheet 7 draws it, not at the
 * width of its type; a width the person set (the resize, 48 to 800 px) takes over.
 */
export function keyStart(
  sizing: Record<string, number | undefined>,
  column: { id: string; getSize(): number },
  first: boolean,
) {
  return first && sizing[column.id] === undefined ? 144 : column.getSize();
}
