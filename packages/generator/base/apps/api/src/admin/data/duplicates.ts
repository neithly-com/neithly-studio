import { type SQL, sql } from "drizzle-orm";

import {
  DataRefusal,
  type Filter,
  type TableColumn,
  type TableDescription,
} from "#src/admin/data/data";

/** Whether `lower()` applies to a column of this Postgres type. */
const isText = (type: string) => /^(text|character varying|varchar|character|char)\b/i.test(type);

/** The other columns of the uniqueness and the case rule a filter `duplicate` carries, checked. */
function scopeOf(filter: Filter): { others: string[]; ignoreCase: boolean } {
  const refused = new DataRefusal(
    400,
    `The filter duplicate on ${filter.column} takes no such value`,
  );
  const given = filter.value;
  if (given === undefined || given === null) return { others: [], ignoreCase: false };
  if (typeof given !== "object" || Array.isArray(given)) throw refused;
  const others = "with" in given ? given.with : [];
  const ignoreCase = "ignoreCase" in given ? given.ignoreCase : false;
  if (
    !Array.isArray(others) ||
    others.length > 15 ||
    !others.every((name): name is string => typeof name === "string") ||
    typeof ignoreCase !== "boolean"
  ) {
    throw refused;
  }
  return { others, ignoreCase };
}

/**
 * Revision 29: the rows that share their value with another row, as a unique index compares: a
 * row with an empty value is shared with none, and `ignoreCase` takes `Ann` and `ann` for one. No
 * value of a row leaves the database: the answer is the rows, never the values.
 */
export function duplicateCondition(
  table: TableDescription,
  filter: Filter,
  columnOf: (table: TableDescription, name: string) => TableColumn,
): SQL {
  const { others, ignoreCase } = scopeOf(filter);
  const columns = [filter.column, ...others].map((name) => columnOf(table, name));
  const keys = columns.map((column) => {
    const name = sql.identifier(column.name);
    return ignoreCase && isText(column.type) ? sql`lower(${name})` : name;
  });
  const names = columns.map((column) => sql.identifier(column.name));
  const from = sql.identifier(table.name);
  return sql`(${sql.join(keys, sql`, `)}) in (select ${sql.join(keys, sql`, `)} from ${from} where ${sql.join(
    names.map((name) => sql`${name} is not null`),
    sql` and `,
  )} group by ${sql.join(keys, sql`, `)} having count(*) > 1)`;
}
