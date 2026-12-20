/** What the builder of a computed column (#519) turns into the expression the writer takes. */

export type BuilderMode = "concat" | "calc" | "date" | "advanced";

/** What a date kind takes: a date; with a second date, or a number of days. */
export const DATE_KINDS = {
  year: "none",
  month: "none",
  day: "none",
  days_between: "column",
  add_days: "number",
} as const;
export type DateKind = keyof typeof DATE_KINDS;

/** A piece: a column of the table, or a fixed text (concatenation) or number (calculation). */
export interface Piece {
  kind: "column" | "fixed";
  value: string;
}

export const ARITHMETIC = ["+", "-", "*", "/", "%"] as const;

/**
 * The expression of the pieces, over the column names: `first_name || ' ' || last_name`, or
 * `price * quantity`. Undefined while a piece is empty or cannot be written (a quote in a text, a
 * number that is not one), which the form says by keeping « Add » disabled.
 */
export function builtExpression(
  mode: "concat" | "calc",
  pieces: readonly Piece[],
  operators: readonly string[],
): string | undefined {
  if (pieces.length < 2) return undefined;
  const written: string[] = [];
  for (const piece of pieces) {
    if (piece.kind === "column") {
      if (piece.value === "") return undefined;
      written.push(piece.value);
    } else if (mode === "concat") {
      if (/['\\]/.test(piece.value)) return undefined;
      written.push(`'${piece.value}'`);
    } else {
      if (!/^\d+(?:\.\d+)?$/.test(piece.value)) return undefined;
      written.push(piece.value);
    }
  }
  return written
    .map((each, place) =>
      place === 0 ? each : `${mode === "concat" ? "||" : (operators[place - 1] ?? "+")} ${each}`,
    )
    .join(" ");
}

/**
 * The expression of a date function over its pieces: `year(created_at)`,
 * `days_between(created_at, shipped_at)`, `add_days(created_at, 7)`. Undefined while a piece is
 * empty, or the days are no whole number.
 */
export function builtDate(kind: DateKind, pieces: readonly Piece[]): string | undefined {
  const first = pieces[0];
  if (first?.kind !== "column" || first.value === "") return undefined;
  const takes = DATE_KINDS[kind];
  if (takes === "none") return `${kind}(${first.value})`;
  const second = pieces[1];
  if (!second) return undefined;
  if (takes === "column") {
    return second.kind === "column" && second.value !== ""
      ? `${kind}(${first.value}, ${second.value})`
      : undefined;
  }
  return second.kind === "fixed" && /^\d+$/.test(second.value)
    ? `${kind}(${first.value}, ${second.value})`
    : undefined;
}
