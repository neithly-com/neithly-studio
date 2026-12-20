import { i18n } from "#src/i18n/i18n";

// The `INSERT` statements of a SQL file, read as the CSV the import already reads: the columns on
// the first line, a row per tuple. A dump rarely holds more than that for a table, and a full SQL
// parser is more than a field of rows needs.

/** A cell of a CSV, quoted when it must be. */
const written = (cell: string) =>
  /[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;

/** The name of a table or a column without its quotes, or its schema: `"public"."orders"` → orders. */
const bare = (name: string) =>
  (name.trim().split(".").pop() ?? "").replaceAll(/^["`[]|["`\]]$/g, "");

/** What a token of VALUES says: null is no value (the default of its column). */
function valueOf(token: string, quoted: boolean) {
  if (quoted) return token;
  const text = token.trim();
  return /^null$/i.test(text) ? "" : text;
}

/** The tuples of a VALUES list, from `start`: each a list of its values; where the list ends. */
function tuplesFrom(sql: string, start: number) {
  const tuples: string[][] = [];
  let at = start;
  while (at < sql.length) {
    const open = sql.indexOf("(", at);
    const end = sql.indexOf(";", at);
    if (open < 0 || (end >= 0 && end < open)) break;
    const values: string[] = [];
    let token = "";
    let quoted = false;
    let i = open + 1;
    for (; i < sql.length; i++) {
      const char = sql[i]!;
      if (char === "'") {
        if (quoted && sql[i + 1] === "'") {
          token += "'";
          i += 1;
        } else {
          quoted = !quoted;
          // A quote starts a text: what follows is kept as it is.
          if (quoted) token = "";
        }
      } else if (!quoted && (char === "," || char === ")")) {
        values.push(valueOf(token, token !== "" && sql[i - 1] === "'"));
        token = "";
        if (char === ")") break;
      } else {
        token += char;
      }
    }
    tuples.push(values);
    at = i + 1;
  }
  return tuples;
}

/**
 * The CSV of the rows that the `INSERT INTO <table> (columns) VALUES …` of a SQL text add, or what
 * is wrong with it: no insert for this table, no column named, a tuple of another length.
 */
export function sqlToCsv(sql: string, table: string): { csv: string } | { error: string } {
  const insert = /insert\s+into\s+([^\s(]+)\s*\(([^)]*)\)\s*values/gi;
  const rows: string[][] = [];
  let columns: string[] | undefined;
  for (const found of sql.matchAll(insert)) {
    if (bare(found[1]!) !== table) continue;
    const names = found[2]!.split(",").map(bare);
    columns ??= names;
    if (names.join() !== columns.join()) {
      return { error: i18n.t("database:pasted.sqlColumns") };
    }
    rows.push(...tuplesFrom(sql, found.index + found[0].length));
  }
  if (!columns) return { error: i18n.t("database:pasted.sqlNone", { table }) };
  const long = rows.findIndex((row) => row.length !== columns.length);
  if (long >= 0) {
    return {
      error: i18n.t("database:pasted.tooLong", {
        row: long + 1,
        values: rows[long]!.length,
        columns: columns.length,
      }),
    };
  }
  return { csv: [columns, ...rows].map((cells) => `${cells.map(written).join(",")}\n`).join("") };
}
