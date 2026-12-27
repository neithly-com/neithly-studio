import { nodeName } from "./node-names";
import type { PlanOperation } from "./plan";

/**
 * What a plan lists by name, for the preview: routes, blocks, variables, providers and the packages
 * it needs. It comes from the plan alone, so no code of the extension is read to say it.
 */
export function listedOf(operations: readonly PlanOperation[]) {
  return {
    routes: operations.flatMap((each) =>
      each.op === "route" ? [{ method: each.method, path: each.path }] : [],
    ),
    blocks: operations.flatMap((each) =>
      each.op === "node" ? [{ name: nodeName(each.file), category: each.category }] : [],
    ),
    env: operations.flatMap((each) =>
      each.op === "env" ? [{ name: each.name, secret: each.secret ?? false }] : [],
    ),
    providers: operations.flatMap((each) =>
      each.op === "provider" ? [{ kind: each.kind, name: each.name }] : [],
    ),
    dependencies: operations.flatMap((each) =>
      each.op === "dependency" ? Object.keys(each.catalog) : [],
    ),
  };
}
