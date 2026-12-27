import { linkOptions } from "@tanstack/react-router";

import { duplicateScope } from "#src/lib/data/filter-tree";
import type { EnvironmentSlugs } from "#src/lib/links";

/**
 * The rows of a table that share their value with another, for the columns a uniqueness covers: the
 * table opened on a filter `duplicate`, so that 2 rows and 430 are as easy to reach, and no value
 * is in the address.
 */
export function duplicateRowsLink(
  { project, environment }: EnvironmentSlugs,
  table: string,
  columns: readonly string[],
  ignoreCase: boolean,
) {
  // Not inferred as a tuple: the route's search takes a list.
  const filters: unknown[] = [
    {
      column: columns[0] ?? "",
      op: "duplicate",
      value: duplicateScope([...columns], ignoreCase),
    },
  ];
  return linkOptions({
    to: "/projects/$project/environments/$environment/database",
    params: { project, environment },
    search: { table, filters },
  });
}
