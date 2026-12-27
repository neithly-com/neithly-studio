import { fieldsOf, partsIn, stringOf } from "./source-tokens";

/** What `tableType("Groups", { unique: true, columns: { … } })` says of the type, read from its tokens. */
export type TypeOptions = {
  label: string;
  unique: boolean;
  /** The tokens of the object given as `columns`, if there is one. */
  columns: readonly string[] | undefined;
};

/**
 * The options of the call of `tableType` that opens at `open`, or undefined when its name is not a
 * string or `unique` is not written as true or false.
 */
export function typeOptionsAt(rest: readonly string[], open: number): TypeOptions | undefined {
  const [label, options] = partsIn(rest, open)?.parts ?? [];
  const said = options && fieldsOf(options);
  const text = stringOf(label);
  const unique = said?.get("unique")?.join("");
  if (!text || (unique !== "true" && unique !== "false")) return undefined;
  return { label: text, unique: unique === "true", columns: said?.get("columns") };
}
