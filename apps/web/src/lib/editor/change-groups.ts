import { fileName, folderOf } from "#src/lib/editor/files";

export interface ChangeGroup<Item> {
  /** The folder, "" for the root. */
  folder: string;
  files: { item: Item; name: string }[];
}

/**
 * The files of a commit by folder, a folder below one that has files of its own listed with it
 * (`orders/blocks` with `orders`): a new application brings dozens of files in as many folders.
 * The root takes none of them in. A file is called by its name, by its path under the group when
 * two of them share it.
 */
export function changeGroups<Item extends { path: string }>(
  items: readonly Item[],
): ChangeGroup<Item>[] {
  const folders = new Set(items.map((item) => folderOf(item.path)));
  const groups = Map.groupBy(items, (item) => {
    const own = folderOf(item.path);
    const parts = own.split("/");
    for (let length = 1; length < parts.length; length += 1) {
      const above = parts.slice(0, length).join("/");
      if (folders.has(above)) return above;
    }
    return own;
  });
  return (
    [...groups]
      // The files of the root last, after the folders.
      .toSorted(([a], [b]) => Number(a === "") - Number(b === "") || a.localeCompare(b))
      .map(([folder, files]) => ({
        folder,
        files: files.map((item) => ({
          item,
          name: files.some(
            (other) => other !== item && fileName(other.path) === fileName(item.path),
          )
            ? item.path.slice(folder === "" ? 0 : folder.length + 1)
            : fileName(item.path),
        })),
      }))
  );
}
