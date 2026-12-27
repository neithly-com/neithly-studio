import { fieldsOf, partsIn, stringOf } from "./source-tokens";
import { callsOf, type filesRead } from "./table-needs";

/** What `tableType("Groups", { unique: true, columns: { … } })` says of the type, read from its tokens. */
export type TypeOptions = {
  label: string;
  unique: boolean;
  /** What is written after `optional:`, as it is: only `true` is allowed, and `undefined` when left out. */
  optional: string | undefined;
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
  return {
    label: text,
    unique: unique === "true",
    optional: said?.get("optional")?.join(""),
    columns: said?.get("columns"),
  };
}

/** `export const people = …`: the name a call is kept under. */
export const keptAs = (tokens: readonly string[], at: number) =>
  tokens[at - 1] === "=" ? tokens[at - 2] : undefined;

/** The types a project may have no table of, as `file#name` like the targets of a link. */
export function optionalTargets(read: ReturnType<typeof filesRead>) {
  const optional = new Set<string>();
  for (const { file, rest, sdk } of read) {
    for (const { at, open } of callsOf(rest, sdk.tableType)) {
      if (typeOptionsAt(rest, open)?.optional === "true")
        optional.add(`${file}#${keptAs(rest, at)}`);
    }
  }
  return optional;
}
