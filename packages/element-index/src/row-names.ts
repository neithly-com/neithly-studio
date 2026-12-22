import type { DbOperation, OutlineNode } from "./types";
import { walkOutline } from "./workflow";

/**
 * The names of a file that hold rows of a table: what `run` keeps of a step that reads one row
 * or several, and the item of a loop over those several. `steps` gives the same by the name of
 * the step's method, for a parameter typed from it. A step that goes on to do something else
 * with its query is not one: only a single query is read as a database step.
 */
export function rowNames(outline: OutlineNode[], text: string) {
  const steps = new Map<string, { database: DbOperation; many: boolean }>();
  walkOutline(outline, (node) => {
    if (node.kind !== "step" || !node.database) return;
    const { operation } = node.database;
    if (operation === "read" || operation === "list") {
      steps.set(node.key, { database: node.database, many: operation === "list" });
    }
  });
  const names = new Map<string, { database: DbOperation; many: boolean }>();
  for (const [, name = "", method = ""] of text.matchAll(/\bconst (\w+) = await this\.(\w+)\(/g)) {
    const step = steps.get(method);
    if (step) names.set(name, step);
  }
  for (const [, item = "", list = ""] of text.matchAll(/\bfor \(const (\w+) of (\w+)\)/g)) {
    const step = names.get(list);
    if (step?.many) names.set(item, { database: step.database, many: false });
  }
  return { names, steps };
}
