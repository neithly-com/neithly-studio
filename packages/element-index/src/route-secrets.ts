import { refuse } from "./edit-writer";
import type { KnownElement } from "./resolve";
import { routeWorkflowsIn } from "./routes";
import { say } from "./say";
import { sourceOf } from "./syntax";

/**
 * A route never reads nor writes a secret column (`privateColumn(…)`), whatever edit changed the
 * query: the drawer of a block gives the same edits as that of a step, and the writer of the
 * parts does not know the columns of other files. So the text an edit gives is checked against the
 * tables the index knows: a method that holds a bare `select()` of a table with secret columns, or
 * names one of them, is refused when the edit added such a use. Rough on purpose (a word of the
 * method that is the name of a secret column counts): refusing too much is the safe side.
 */
export function uses(path: string, text: string, elements: readonly KnownElement[]) {
  const secrets = elements.flatMap((element) => {
    const names = element.columns?.flatMap((column) => (column.private ? [column.name] : []));
    return element.kind === "table" && element.declaredAs && names?.length
      ? [{ table: element.declaredAs, names }]
      : [];
  });
  const found: string[] = [];
  if (secrets.length === 0) return found;
  const escaped = (name: string) => name.replaceAll("$", "\\$");
  for (const { indexed } of routeWorkflowsIn(path, sourceOf(text))) {
    const method = text.slice(indexed.at.from, indexed.at.to);
    for (const { table, names } of secrets) {
      const T = escaped(table);
      if (!new RegExp(`(?<![\\w$])${T}(?![\\w$])`).test(method)) continue;
      // A table with secrets is named only to be queried by what the writer of the blocks gives:
      // `from(T)`, `insert(T)`, `update(T)`, `delete(T)`, one of its plain columns. A join, a spread,
      // `getTableColumns(T)` or `query.T` names it otherwise; and a `select()` or a `returning()`
      // with no columns, in a method that names it, may give every column.
      const allowed = new RegExp(
        `(?:\\b(?:from|insert|update|delete)\\(\\s*${T}\\s*\\))|(?:(?<![\\w$])${T}\\.(?!(?:${names.map(escaped).join("|")})(?![\\w$]))[\\w$]+)`,
        "g",
      );
      // The relational API gives every column of the table.
      for (const _ of method.matchAll(new RegExp(`\\.query\\.${T}\\b`, "g")))
        found.push(`${table}:query`);
      const rest = method.replace(allowed, "");
      for (const _ of rest.matchAll(new RegExp(`(?<![\\w$])${T}(?![\\w$])`, "g")))
        found.push(table);
      for (const _ of method.matchAll(
        /\.(?:select|selectDistinct|returning)\s*\(\s*(?:\/\*.*?\*\/\s*)*\)/gs,
      ))
        found.push(`${table}:bare`);
      for (const name of names) {
        for (const _ of method.matchAll(new RegExp(`(?<![\\w$])${escaped(name)}(?![\\w$])`, "g"))) {
          found.push(`${table}.${name}`);
        }
      }
    }
  }
  return found;
}

/** Refuses a text that uses secret columns more than the one before it. */
export function checkSecrets(
  path: string,
  before: string,
  after: string,
  elements: readonly KnownElement[],
) {
  // By kind of use: one added counts, and one swapped for another at the same total does too.
  const was = uses(path, before, elements);
  const count = (list: string[], key: string) => list.filter((each) => each === key).length;
  const now = uses(path, after, elements);
  if (now.some((key) => count(now, key) > count(was, key))) refuse(say("controller.secretUsed"));
}
