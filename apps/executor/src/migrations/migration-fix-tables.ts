import {
  applyChanges,
  editWorkflow,
  type IndexedTable,
  readFile,
  snakeCased,
} from "@repo/element-index";

import { type Fix, FixRefused } from "#src/migrations/migration-fix";

// The table files a fix changes (ADR 0087): a column made optional, a column put back as the last
// version Dev ran had it. What else the file says, and its other columns, stays as it is.

const tablesOf = (path: string, text: string) =>
  readFile(path, text).elements.filter(
    (element): element is IndexedTable => element.kind === "table",
  );

/** A column by the name the database gives it: its key, or that key in snake case. */
function find(tables: IndexedTable[], table: string, column: string) {
  const owner = tables.findIndex((one) => one.name === table);
  const found = tables[owner]?.columns.find(
    (one) => one.name === column || snakeCased(one.name) === column,
  );
  return { owner, found };
}

function edited(path: string, text: string, edit: Parameters<typeof editWorkflow>[2]) {
  const result = editWorkflow(path, text, edit);
  if ("refused" in result) throw new FixRefused(result.refused);
  return applyChanges(text, result.changes);
}

/**
 * The text of a table file once the fixes of its tables are made. `previous` is the file as the
 * last version Dev ran had it, none when the file was not there: a column cannot be put back then.
 */
export function fixTableFile(
  path: string,
  current: string,
  previous: string | null,
  fixes: Fix[],
): string {
  let text = current;
  for (const fix of fixes) {
    if (fix.action === "value") continue;
    const { found } = find(tablesOf(path, text), fix.table, fix.column);
    if (!found) continue;
    if (fix.action === "optional") {
      text = edited(path, text, { kind: "column-optional", at: found.at.from, optional: true });
      continue;
    }
    const before =
      previous === null ? undefined : find(tablesOf(path, previous), fix.table, fix.column);
    if (!before?.found) {
      // New since Dev ran: it goes.
      text = edited(path, text, { kind: "column-remove", at: found.at.from });
      continue;
    }
    const old = previous!.slice(before.found.at.from, before.found.at.to);
    text = `${text.slice(0, found.at.from)}${old}${text.slice(found.at.to)}`;
    // The type it had may need an import the file dropped: the index says so.
    if (readFile(path, text).problems.length > readFile(path, current).problems.length) {
      throw new FixRefused(
        `${fix.table}.${fix.column} cannot be put back: its old type is not imported`,
      );
    }
  }
  return text;
}
