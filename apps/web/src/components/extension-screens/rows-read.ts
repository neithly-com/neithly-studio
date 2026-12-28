import type { Where } from "#src/components/extension-screens/document-field";
import type { TableComponent } from "#src/components/extension-screens/table-data";

/** The same screen reading the data of another extension: only to read, never to write. */
export const readerOf = (from: Where, extension: string | undefined): Where =>
  extension === undefined ? from : { ...from, extension };

/**
 * Whether the rows of a table were read, so that "no rows" is true and not only "not yet": the
 * index of the branch is there, or the document of the rows is (a failed refetch over data keeps
 * it, the data first as the pages do), or its extension does not share it (nothing to read). While
 * they load, or when the reading failed with nothing from before, the table says no such thing.
 * `documents` answer `wanted`, one each.
 */
export function rowsRead(
  source: TableComponent["rows"],
  where: Where,
  wanted: readonly { from: Where; file: string }[],
  documents: readonly { data?: unknown }[],
  indexRead: boolean,
  unshared: readonly string[],
) {
  if ("tool" in source) return indexRead;
  if (source.extension !== undefined && unshared.includes(source.extension)) return true;
  const at = wanted.findIndex(
    (one) =>
      one.from.extension === readerOf(where, source.extension).extension &&
      one.file === source.document,
  );
  return documents[at]?.data !== undefined;
}

/** Keeps the first entry of each key, in order. */
export function firstOfEach<T extends readonly [string, unknown]>(entries: T[]): T[] {
  return entries.filter((entry, at) => entries.findIndex((one) => one[0] === entry[0]) === at);
}
