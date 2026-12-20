/**
 * A constraint over a whole row, typed as an expression over `value` (`value.a >= value.b * 2`)
 * and written as the SQL of a `check(…)` of the table (#535). Only what SQL says the same way is
 * taken: the columns, numbers, text, arithmetic, comparisons, `&&`, `||` and `!`. Anything else is
 * refused, so that what is typed never reaches the database as something it did not mean.
 */

export interface RowCheckSql {
  /** The inside of the `sql` template, the columns as `${table.name}`. */
  sql: string;
  /** The columns it reads. */
  columns: string[];
}

const TOKEN =
  /\s+|value\.([A-Za-z_][A-Za-z0-9_]*)|"([^"\\]*)"|'([^'\\]*)'|(\d+(?:\.\d+)?)|(===|!==|==|!=|>=|<=|&&|\|\||[<>+\-*/%()!])|([\s\S])/y;

const OPERATORS: Record<string, string> = {
  "===": "=",
  "==": "=",
  "!==": "<>",
  "!=": "<>",
  "&&": "AND",
  "||": "OR",
  "!": "NOT",
};

/** The SQL of an expression, or the first thing in it that SQL would not read the same way. */
export function rowCheckSql(
  expression: string,
  parameter: string,
): RowCheckSql | { refused: string } {
  const columns: string[] = [];
  const parts: string[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < expression.length) {
    const start = TOKEN.lastIndex;
    const match = TOKEN.exec(expression);
    if (!match) return { refused: expression.slice(start, start + 1) };
    const [whole, column, double, single, number, operator, other] = match;
    if (other !== undefined) return { refused: other };
    if (column !== undefined) {
      if (!columns.includes(column)) columns.push(column);
      parts.push(`\${${parameter}.${column}}`);
    } else if (double !== undefined || single !== undefined) {
      parts.push(`'${(double ?? single!).replaceAll("'", "''")}'`);
    } else if (number !== undefined) {
      parts.push(number);
    } else if (operator !== undefined) {
      parts.push(OPERATORS[operator] ?? operator);
    } else if (whole.trim() === "") {
      continue;
    }
  }
  if (columns.length === 0) return { refused: expression.trim() };
  return { sql: parts.join(" ").replace(/\( /g, "(").replace(/ \)/g, ")"), columns };
}
