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

/**
 * The functions of dates: what they say, and the SQL each writes over its arguments (#519). A
 * year, a month or a day of a date; the days from one date to another; a date and some days later.
 */
export const DATE_FUNCTIONS = ["year", "month", "day", "days_between", "add_days"] as const;

const DATE_ARITY: Record<(typeof DATE_FUNCTIONS)[number], number> = {
  year: 1,
  month: 1,
  day: 1,
  days_between: 2,
  add_days: 2,
};

const dateSql = (name: (typeof DATE_FUNCTIONS)[number], args: string[]): string => {
  const [first = "", second = ""] = args;
  switch (name) {
    case "days_between":
      return `((${second})::date - (${first})::date)`;
    case "add_days":
      return `(${first} + ${second} * interval '1 day')`;
    default:
      return `date_part('${name}', ${first})`;
  }
};

/** The end of the call that opens at `open` (a parenthesis), and its arguments, or undefined. */
function callAt(expression: string, open: number): { end: number; args: string[] } | undefined {
  const args: string[] = [];
  let depth = 0;
  let quote: string | undefined;
  let from = open + 1;
  for (let at = open; at < expression.length; at += 1) {
    const char = expression[at]!;
    if (quote) {
      if (char === quote) quote = undefined;
    } else if (char === "'" || char === '"') {
      quote = char;
    } else if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth -= 1;
      if (depth === 0) {
        args.push(expression.slice(from, at));
        return { end: at + 1, args };
      }
    } else if (char === "," && depth === 1) {
      args.push(expression.slice(from, at));
      from = at + 1;
    }
  }
  return undefined;
}

const TEXT_FUNCTIONS = new Set(["lower", "upper", "concat"]);

const TOKEN =
  /\s+|([A-Za-z_][A-Za-z0-9_]*)|"([^"\\]*)"|'([^'\\]*)'|(\d+(?:\.\d+)?)|(\|\||[+\-*/%(),])|([\s\S])/y;

export interface VirtualSql {
  /** The inside of the template, the columns as `${table.name}`. */
  sql: string;
  /** What the select gives it: a text when it joins or says text, else a number. */
  type: "string" | "number";
  /** Whether it reads a column. */
  reads: boolean;
}

/** The `sql` of an expression over the columns of a table, or the first thing it does not take. */
export function virtualSql(
  expression: string,
  columns: readonly string[],
  table: string,
): VirtualSql | { refused: string } {
  const done = translate(expression, columns, table);
  if ("refused" in done) return done;
  if (!done.reads) return { refused: expression.trim() };
  return done;
}

function translate(
  expression: string,
  columns: readonly string[],
  table: string,
): VirtualSql | { refused: string } {
  const parts: string[] = [];
  let text = false;
  let reads = false;
  // Its own, as a date function reads its arguments with the same words.
  const token = new RegExp(TOKEN);
  while (token.lastIndex < expression.length) {
    const start = token.lastIndex;
    const match = token.exec(expression);
    if (!match) return { refused: expression.slice(start, start + 1) };
    const [whole, word, double, single, number, operator, other] = match;
    if (other !== undefined) return { refused: other };
    if (word !== undefined) {
      const call = expression.slice(token.lastIndex).trimStart().startsWith("(");
      const lower = word.toLowerCase();
      if (call && (DATE_FUNCTIONS as readonly string[]).includes(lower)) {
        const name = lower as (typeof DATE_FUNCTIONS)[number];
        const open = expression.indexOf("(", token.lastIndex);
        const found = callAt(expression, open);
        if (!found || found.args.length !== DATE_ARITY[name]) return { refused: word };
        const args: string[] = [];
        for (const arg of found.args) {
          const inner = translate(arg, columns, table);
          if ("refused" in inner) return inner;
          reads ||= inner.reads;
          args.push(inner.sql);
        }
        parts.push(dateSql(name, args));
        if (name === "add_days") text = true;
        token.lastIndex = found.end;
      } else if (call && (VIRTUAL_FUNCTIONS as readonly string[]).includes(lower)) {
        parts.push(lower);
        if (TEXT_FUNCTIONS.has(lower)) text = true;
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
  const sql = parts.join(" ").replace(/\( /g, "(").replace(/ \)/g, ")").replace(/ ,/g, ",");
  return { sql, type: text ? "string" : "number", reads };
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
  return other ? undefined : readDates(said.trim());
}

/**
 * The date functions back from their SQL, innermost first: what only a parenthesis-free argument
 * says. One nested deeper stays SQL, which the form then leaves to the code.
 */
function readDates(sql: string): string {
  let now = sql;
  for (let round = 0; round < 8; round += 1) {
    const next = now
      .replace(/date_part\('(year|month|day)',\s*([^()]*)\)/g, "$1($2)")
      .replace(/\(\(([^()]*)\)::date - \(([^()]*)\)::date\)/g, "days_between($2, $1)")
      .replace(/\(([^()]*?) \+ ([^()]*?) \* interval '1 day'\)/g, "add_days($1, $2)");
    if (next === now) break;
    now = next;
  }
  return now;
}

/**
 * Whether an expression read from the code is one the form says (#519): its words are columns, or
 * functions it offers. The columns are not known when the code is read, so any word that is no
 * function is taken for one.
 */
export function isVirtualExpression(expression: string): boolean {
  const words = expression.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];
  const functions = new Set<string>([...VIRTUAL_FUNCTIONS, ...DATE_FUNCTIONS]);
  const columns = words.filter((word) => !functions.has(word));
  return !("refused" in virtualSql(expression, columns, "t"));
}
