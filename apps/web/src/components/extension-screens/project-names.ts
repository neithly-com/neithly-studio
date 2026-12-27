import type { ExtensionScreenComponent } from "@repo/schemas";

import { fill, type Vars, type Where } from "#src/components/extension-screens/document-field";
import { useTypedTable } from "#src/components/extension-screens/typed-tables";
import { useIndexWithDrafts } from "#src/components/index-with-drafts";
import { EXTENSION_PACKAGE, readAt } from "#src/lib/extension-screens";

type FieldComponent = Extract<ExtensionScreenComponent, { type: "field" }>;

/**
 * The tables of the project, or the columns of the one another field holds, as the tool knows its
 * code at the branch (changes included): the options of a `select` that names what the database has.
 * With a `type`, only the table the project marked with that type of the extension.
 */
export function useProjectNames(
  where: Where,
  from: FieldComponent["from"],
  value: unknown,
  vars: Vars,
): string[] {
  const index = useIndexWithDrafts(where.projectId, where.branch, { enabled: from !== undefined });
  // Only the table the project marked with a type of the extension, when the field says so.
  const typed = useTypedTable(
    where,
    from?.tool === "tables" ? from.type : undefined,
    from?.tool === "tables" ? from.extension : undefined,
  );
  if (from === undefined) return [];
  if (from.tool === "tables" && from.type !== undefined) {
    return typed.table === undefined ? [] : [typed.table.table];
  }
  const tables = (index.data?.elements ?? []).flatMap((element) =>
    element.kind === "table" && element.name !== undefined
      ? [{ ...element, name: element.name }]
      : [],
  );
  if (from.tool === "tables") {
    return tables
      .filter((table) => from.extensionTables || !EXTENSION_PACKAGE.test(table.path))
      .map((table) => table.name)
      .toSorted((a, b) => a.localeCompare(b));
  }
  const chosen = readAt(value, fill(from.table, vars));
  return typeof chosen === "string"
    ? (tables.find((table) => table.name === chosen)?.columns.map((column) => column.name) ?? [])
    : [];
}
