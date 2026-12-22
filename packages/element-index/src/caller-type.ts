import type { SyntaxNode } from "@lezer/common";

import type { Source } from "./syntax";

// How a workflow says it can take the signed-in user of its route (ADR 0069): in what its class
// implements, `WorkflowRun<Input, unknown, CurrentUser>`.

/** The name the editor gives the caller, in the controller, in `run` and in its steps. */
export const CALLER = "currentUser";
export const CALLER_TYPE = "CurrentUser";

/** The `WorkflowRun<…>` the class of a workflow implements, and its type arguments. */
export function contractOf(declared: SyntaxNode, source: Source) {
  const named = (node: SyntaxNode | null) =>
    node?.name === "TypeName" && source.of(node) === "WorkflowRun";
  for (let node = declared.firstChild; node; node = node.nextSibling) {
    if (named(node)) return { node, types: [] };
    if (node.name !== "ParameterizedType" || !named(node.firstChild)) continue;
    const types: SyntaxNode[] = [];
    let type = node.getChild("TypeArgList")?.firstChild ?? null;
    for (; type; type = type.nextSibling) {
      if (!["<", ">", ","].includes(type.name)) types.push(type);
    }
    return { node, types };
  }
  return undefined;
}

/** Whether the class of a workflow says it can take the signed-in user. */
export function takesCaller(declared: SyntaxNode, source: Source) {
  const type = contractOf(declared, source)?.types[2];
  return type !== undefined && source.of(type) === CALLER_TYPE;
}
