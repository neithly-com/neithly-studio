/** What the builder of a computed column (#519) turns into the expression the writer takes. */

export type BuilderMode = "concat" | "calc" | "advanced";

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
  mode: Exclude<BuilderMode, "advanced">,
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
