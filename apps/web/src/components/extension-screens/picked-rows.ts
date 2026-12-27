import type { PickedRows } from "@repo/extensions/screens";

import { useListProjects, useReadEnvironmentTables } from "#src/api/generated/api";
import type { Where } from "#src/components/extension-screens/document-field";
import { useTypedTable } from "#src/components/extension-screens/typed-tables";
import { peopleTableOf, TOOL_PEOPLE_TABLE } from "#src/lib/data/people-table";
import { retryUnlessEnvironment } from "#src/lib/runs/runs";

export type TableRows = { table: string; label: string; value: string };

/**
 * The table, the label column and the value column a picker lists. `{ tool: "people" }` is the table
 * of the people of the project, as Dev says it (ADR 0100); a Dev that says none, or that cannot be
 * asked, has them in `auth_users`. `undefined` while that is still being read, so nothing is asked of
 * a table that may be the wrong one. `{ tool: "type" }` is the table the project marked with a type of
 * the extension: its identifier, and the column that answers the need `name` for the label (the
 * identifier without one); `undefined` while that is read, and when the project has none.
 */
export function useResolvedRows(rows: PickedRows | undefined, where: Where): TableRows | undefined {
  const asksType = rows !== undefined && "tool" in rows && rows.tool === "type";
  const typed = useTypedTable(
    where,
    asksType ? rows.type : undefined,
    asksType ? rows.extension : undefined,
  );
  const asksPeople = rows !== undefined && "tool" in rows && rows.tool === "people";
  const projects = useListProjects();
  const project = projects.data?.projects.find(
    (one) => one.id === where.projectId || one.slug === where.projectId,
  );
  const dev = project?.environments.find((environment) => environment.slug === "dev")?.id;
  const tables = useReadEnvironmentTables(project?.id ?? where.projectId, dev ?? "", {
    query: { retry: retryUnlessEnvironment, enabled: asksPeople && dev !== undefined },
  });
  if (rows === undefined) return undefined;
  if (!("tool" in rows)) return rows;
  if (rows.tool === "type") {
    const table = typed.table;
    if (table === undefined) return undefined;
    return {
      table: table.table,
      value: table.id,
      label: table.columns[typed.owner]?.name ?? table.name[0] ?? table.id,
    };
  }
  if (tables.data === undefined && !tables.isError) return undefined;
  const { name, columns } = peopleTableOf(tables.data?.tables ?? []);
  return {
    table: name,
    value: columns.id,
    label: columns.displayName[0] ?? (name === TOOL_PEOPLE_TABLE ? "name" : columns.id),
  };
}
