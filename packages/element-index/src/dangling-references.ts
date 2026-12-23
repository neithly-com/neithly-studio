import type { IndexedTable } from "./types";

/** A column that still points at a table the commit deletes. */
export interface DanglingReference {
  /** The file of the table that keeps the pointer. */
  path: string;
  /** Its name in the database, or its variable when the code does not give one. */
  table: string;
  column: string;
  /** The table deleted, as the pointer names it. */
  target: string;
}

/**
 * The foreign keys left pointing at tables a commit deletes. TypeScript sees it in the file that
 * keeps the pointer, which a commit that only deletes does not list: asked about the files of the
 * commit alone, it says « no error » and the migration is never written (test of 2026-12-23,
 * scenario 13, R4).
 *
 * `deleted` are the tables of the files removed, as they were; `kept` the tables the branch will
 * have once the commit is made.
 */
export function danglingReferences(
  deleted: readonly IndexedTable[],
  kept: readonly IndexedTable[],
): DanglingReference[] {
  const targets = new Map(
    deleted.flatMap((table) =>
      table.declaredAs === undefined ? [] : [[table.declaredAs, table] as const],
    ),
  );
  if (targets.size === 0) return [];
  return kept.flatMap((table) =>
    table.columns.flatMap((column) => {
      const target = column.references && targets.get(column.references.table);
      // A table kept under the same file is no table of another commit: the file is what counts.
      if (!target || target.path === table.path) return [];
      return [
        {
          path: table.path,
          table: table.name ?? table.declaredAs ?? table.path,
          column: column.name,
          target: target.name ?? target.declaredAs ?? target.path,
        },
      ];
    }),
  );
}
