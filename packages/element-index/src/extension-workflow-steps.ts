import type { SyntaxNode } from "@lezer/common";

import { argumentsOf, children, type Source } from "./syntax";

/**
 * What a workflow of an extension is drawn as: the calls its function makes to the engine, in the
 * order they are written. Only these four are read; any other statement leaves the workflow
 * unread, so that a preview never shows half of one.
 */
export type WorkflowStep =
  | { kind: "step"; label: string }
  | { kind: "sleep"; duration: string }
  | { kind: "wait"; event: string }
  | { kind: "emit"; event: string };

const IGNORED = new Set(["{", "}", "LineComment", "BlockComment"]);

/** How many names a declaration gives a value: `const a = 1, b = 2` is two, and only one is read. */
const declarators = (declaration: SyntaxNode) =>
  children(declaration).filter((child) => child.name === "VariableDefinition").length;

/** The call a statement is made of, with or without `await`, kept in a variable or not. */
function callOf(statement: SyntaxNode) {
  const expression =
    statement.name === "ExpressionStatement"
      ? statement.firstChild
      : statement.name === "VariableDeclaration" && declarators(statement) === 1
        ? statement.lastChild
        : undefined;
  // `const receipt = await step(…)` keeps what the step gave: it is still that step.
  const held = expression?.name === ";" ? expression.prevSibling : expression;
  if (held?.name === "AwaitExpression") {
    return children(held).find((child) => child.name === "CallExpression");
  }
  return held?.name === "CallExpression" ? held : undefined;
}

function stepOf(call: SyntaxNode, source: Source): WorkflowStep | undefined {
  const callee = call.firstChild;
  if (callee?.name !== "VariableName") return undefined;
  const [first] = argumentsOf(call);
  const named = source.string(first);
  switch (source.of(callee)) {
    case "step":
      return named === undefined ? undefined : { kind: "step", label: named };
    case "sleep":
      return named === undefined ? undefined : { kind: "sleep", duration: named };
    case "waitFor":
      return first === undefined ? undefined : { kind: "wait", event: source.of(first) };
    case "emit":
      return first === undefined ? undefined : { kind: "emit", event: source.of(first) };
    default:
      return undefined;
  }
}

/**
 * The steps of the function given to `workflow()`, or undefined when it is not written as a block
 * of those calls and nothing else (a loop, a condition, a value computed on the way, a function
 * given by name): it is then left to the code.
 */
export function stepsOfRun(run: SyntaxNode | undefined, source: Source) {
  if (run?.name !== "ArrowFunction" && run?.name !== "FunctionExpression") return undefined;
  const block = run.getChild("Block");
  if (!block) return undefined;
  const steps: WorkflowStep[] = [];
  for (const statement of children(block).filter((child) => !IGNORED.has(child.name))) {
    const call = callOf(statement);
    const step = call && stepOf(call, source);
    if (!step) return undefined;
    steps.push(step);
  }
  return steps;
}
