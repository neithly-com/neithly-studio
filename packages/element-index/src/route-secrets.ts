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
  if (secrets.length === 0) return 0;
  let count = 0;
  for (const { indexed } of routeWorkflowsIn(path, sourceOf(text))) {
    const method = text.slice(indexed.at.from, indexed.at.to);
    for (const { table, names } of secrets) {
      if (!new RegExp(`\\b${table}\\b`).test(method)) continue;
      if (new RegExp(`\\.select\\(\\s*\\)\\s*\\.from\\(\\s*${table}\\b`).test(method)) count++;
      for (const name of names)
        count += method.match(new RegExp(`\\b${name}\\b`, "g"))?.length ?? 0;
    }
  }
  return count;
}

/** Refuses a text that uses secret columns more than the one before it. */
export function checkSecrets(
  path: string,
  before: string,
  after: string,
  elements: readonly KnownElement[],
) {
  if (uses(path, after, elements) > uses(path, before, elements)) {
    refuse(say("controller.secretUsed"));
  }
}
