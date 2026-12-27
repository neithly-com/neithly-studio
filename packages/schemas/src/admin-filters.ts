import { z } from "zod";

import { type RowFilterNode, rowFilterSchema } from "./admin";

/** The filters of a request as the admin API reads them, none when there are none or no good ones. */
function parsedFilters(text: string | undefined) {
  if (text === undefined) return undefined;
  try {
    return z.array(rowFilterSchema).parse(JSON.parse(text));
  } catch {
    return undefined;
  }
}

/** The filters themselves, those of the groups included. */
const leavesOf = (nodes: readonly RowFilterNode[]): RowFilterNode[] =>
  nodes.flatMap((node) =>
    "all" in node ? leavesOf(node.all) : "any" in node ? leavesOf(node.any) : [node],
  );

/** Whether a list of filters in JSON has one that uses `op`. */
const filtersUse = (text: string | undefined, op: string) =>
  leavesOf(parsedFilters(text) ?? []).some((filter) => "op" in filter && filter.op === op);

/**
 * Whether a list of filters in JSON uses `in`, which only revision 15 reads: the platform asks
 * for it first, so that an older project is said to need regenerating rather than refusing.
 */
export const filtersUseIn = (text: string | undefined) => filtersUse(text, "in");

/** Whether it uses `duplicate`, which only revision 29 reads (`rows.duplicates`). */
export const filtersUseDuplicate = (text: string | undefined) => filtersUse(text, "duplicate");

/**
 * Whether a list of filters in JSON holds a group, which only revision 24 reads (`rows.groups`): the
 * platform asks for it first, as for `in`.
 */
export function filtersUseGroups(text: string | undefined) {
  return parsedFilters(text)?.some((node) => "all" in node || "any" in node) ?? false;
}

/** The other columns a filter `duplicate` reads with its own (`value.with`). */
function otherColumnsOf(filter: RowFilterNode): string[] {
  if (!("op" in filter) || filter.op !== "duplicate") return [];
  const { value } = filter;
  if (typeof value !== "object" || value === null || !("with" in value)) return [];
  return Array.isArray(value.with)
    ? value.with.filter((name): name is string => typeof name === "string")
    : [];
}

/** The columns a list of filters in JSON reads, those of its groups included. */
export function filteredColumns(text: string | undefined) {
  return leavesOf(parsedFilters(text) ?? []).flatMap((filter) =>
    "column" in filter ? [filter.column, ...otherColumnsOf(filter)] : [],
  );
}
