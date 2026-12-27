import type { Where } from "#src/components/extension-screens/document-field";
import { needLabel, useTableTypes } from "#src/components/table-types/table-types";

/**
 * What the project made of a type of the extension: its table, and the column of each need. With
 * `extension` (a key), the type is that of another extension, whose screen this is not.
 */
export function useTypedTable(where: Where, name: string | undefined, extension?: string) {
  const owner = extension ?? where.extension;
  const read = useTableTypes(where.projectId, where.branch, { enabled: name !== undefined });
  const asked = name === undefined ? undefined : `${owner}:${name}`;
  const type = read.types?.find((each) => each.type === asked);
  return {
    /** False while the types are still being read: nothing is said of a table that may be there. */
    read: name === undefined || read.types !== undefined,
    /** The types could not be read (and none was read before): said, not left as an empty part. */
    failed: read.types === undefined && read.error !== undefined,
    table: type?.tables[0],
    /** The type itself, to name it beside its table. */
    type,
    /** The key of the extension that asks the needs of the type: its columns are read under it. */
    owner,
    /** What the author calls each need asked of it, by the name it gave it. */
    labels: new Map(
      (type?.asked ?? []).flatMap(({ columns }) =>
        columns.map((one) => [one.name, needLabel(one)]),
      ),
    ),
  };
}
