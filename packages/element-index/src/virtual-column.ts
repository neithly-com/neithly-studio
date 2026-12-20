/**
 * A column a read computes (#519): `select({ full_name: sql<string>\`${t.first} || ' ' || ${t.last}\` })`.
 * It is typed over the columns of the table by their names (`first || ' ' || last`) and written as
 * the `sql` of the select. Only the columns, text, numbers, + - * / %, `||`, parentheses and a few
 * functions are taken: anything else is refused, so that what is typed is what the database runs.
 */

/** The functions of SQL a virtual column may call, by their name. */
export const VIRTUAL_FUNCTIONS = [
  "lower",
  "upper",
  "concat",
  "coalesce",
  "length",
  "abs",
  "round",
] as const;

const TEXT_FUNCTIONS = new Set(["lower", "upper", "concat"]);

const TOKEN =
  /\s+|([A-Za-z_][A-Za-z0-9_]*)|"([^"\\]*)"|'([^'\\]*)'|(\d+(?:\.\d+)?)|(\|\||[+\-*/%(),])|([\s\S])/y;

export interface VirtualSql {
  /** The inside of the template, the columns as `${table.name}`. */
  sql: string;
  /** What the select gives it: a text when it joins or says text, else a number. */
  type: "string" | "number";
}

/** The `sql` of an expression over the columns of a table, or the first thing it does not take. */
export function virtualSql(
  expression: string,
  columns: readonly string[],
  table: string,
): VirtualSql | { refused: string } {
  const parts: string[] = [];
  let text = false;
  let reads = false;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < expression.length) {
    const start = TOKEN.lastIndex;
    const match = TOKEN.exec(expression);
    if (!match) return { refused: expression.slice(start, start + 1) };
    const [whole, word, double, single, number, operator, other] = match;
    if (other !== undefined) return { refused: other };
    if (word !== undefined) {
      const call = expression.slice(TOKEN.lastIndex).trimStart().startsWith("(");
      if (call && (VIRTUAL_FUNCTIONS as readonly string[]).includes(word.toLowerCase())) {
        parts.push(word.toLowerCase());
        if (TEXT_FUNCTIONS.has(word.toLowerCase())) text = true;
      } else if (!call && columns.includes(word)) {
        parts.push(`\${${table}.${word}}`);
        reads = true;
      } else {
        return { refused: word };
      }
    } else if (double !== undefined || single !== undefined) {
      parts.push(`'${(double ?? single!).replaceAll("'", "''")}'`);
      text = true;
    } else if (number !== undefined) {
      parts.push(number);
    } else if (operator !== undefined) {
      if (operator === "||") text = true;
      parts.push(operator);
    } else if (whole.trim() !== "") {
      return { refused: whole };
    }
  }
  if (!reads) return { refused: expression.trim() };
  const sql = parts.join(" ").replace(/\( /g, "(").replace(/ \)/g, ")").replace(/ ,/g, ",");
  return { sql, type: text ? "string" : "number" };
}

/**
 * The expression a template says, the columns by their names; undefined when it holds anything but
 * `${table.column}`, which the form then leaves to the code.
 */
export function virtualExpression(template: string, table: string): string | undefined {
  const inside = template.slice(1, -1);
  let other = false;
  const said = inside.replace(/\$\{([^}]*)\}/g, (_, code: string) => {
    const match = new RegExp(`^\\s*${table}\\.([A-Za-z_][A-Za-z0-9_]*)\\s*$`).exec(code);
    if (!match) {
      other = true;
      return "";
    }
    return match[1]!;
  });
  return other ? undefined : said.trim();
}

/**
 * Whether an expression read from the code is one the form says (#519): its words are columns, or
 * functions it offers. The columns are not known when the code is read, so any word that is no
 * function is taken for one.
 */
export function isVirtualExpression(expression: string): boolean {
  const words = expression.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];
  const functions = new Set<string>(VIRTUAL_FUNCTIONS);
  const columns = words.filter((word) => !functions.has(word));
  return !("refused" in virtualSql(expression, columns, "t"));
}
