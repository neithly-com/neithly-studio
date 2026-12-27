import type { SyntaxNode } from "@lezer/common";

import { said } from "./say";
import { findAll, type Source } from "./syntax";
import type { Problem } from "./types";
import { calleeOf, type ClassInfo, thisMember } from "./workflow";

interface Where {
  path: string;
  source: Source;
  klass: ClassInfo;
  problems: Problem[];
}

/**
 * The steps of `run` that the editor does not draw as blocks (#2162): those made by a private
 * method of the class, and those in a branch of a ternary. They run, but the diagram and the
 * effects preview leave them out, so the editor says so rather than showing a lone Code block.
 * `isStep` is what the checks call a step or an engine primitive; `kept` tells the nodes of `run`
 * that the replay does run (not a step's own function).
 */
export function checkHiddenSteps(
  body: SyntaxNode,
  where: Where,
  isStep: (call: SyntaxNode) => boolean,
  kept: (node: SyntaxNode) => boolean,
) {
  const { source, klass } = where;
  const stepsIn = (node: SyntaxNode) =>
    findAll(node, (inner) => inner.name === "CallExpression").filter(isStep);
  const report = (node: SyntaxNode, key: "stepInMethod" | "stepInTernary", values = {}) =>
    where.problems.push({
      severity: "warning",
      code: key === "stepInMethod" ? "step-in-method" : "step-in-ternary",
      ...said(`problem.${key}`, values),
      path: where.path,
      at: source.at(node),
    });

  for (const call of findAll(body, (node) => node.name === "CallExpression").filter(kept)) {
    const name = thisMember(calleeOf(call), source);
    const method =
      name === undefined || klass.steps.has(name) ? undefined : klass.methods.get(name);
    const first = method ? stepsIn(method)[0] : undefined;
    if (name !== undefined && first) {
      report(call, "stepInMethod", { name, line: source.at(first).line });
    }
  }
  for (const ternary of findAll(body, (node) => node.name === "ConditionalExpression").filter(
    kept,
  )) {
    if (stepsIn(ternary).length > 0) report(ternary, "stepInTernary");
  }
}
