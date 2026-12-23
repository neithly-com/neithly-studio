import type { SyntaxNode } from "@lezer/common";

import { children, findAll, type Source } from "./syntax";
import { forCondition, parenthesized } from "./workflow";

// A loop whose condition can never turn false, read from the code without running it. The lint
// rules say part of it (`no-unmodified-loop-condition`, `no-unnecessary-condition`), but they run
// on a Node process and not beside the graph, and they see neither `input.retries` nor
// `order.status`. Whenever this cannot be sure, it says nothing: the engine cuts what it misses.

/** Its condition always holds (`always`), or nothing in it changes it (`unchanged`). */
export type Endless = "always" | "unchanged";

export const LOOPS = ["WhileStatement", "DoStatement", "ForStatement"];

const FUNCTIONS = new Set([
  "ArrowFunction",
  "FunctionExpression",
  "FunctionDeclaration",
  "MethodDeclaration",
  "ClassDeclaration",
  "ClassExpression",
]);

/** The methods that change a list, a set or a map in place. */
export const CHANGING = new Set([
  "push",
  "unshift",
  "splice",
  "pop",
  "shift",
  "fill",
  "sort",
  "reverse",
  "add",
  "set",
  "delete",
  "clear",
]);

/** What a condition may hold that can change between two turns, or changes something itself. */
const MOVING = new Set([
  "CallExpression",
  "NewExpression",
  "AwaitExpression",
  "YieldExpression",
  "TaggedTemplateExpression",
  "AssignmentExpression",
  "PostfixExpression",
  "this",
]);

const UNKNOWN = Symbol("unknown");
type Known = string | number | boolean | null | undefined | typeof UNKNOWN;

const ancestorsOf = function* (node: SyntaxNode) {
  for (let parent = node.parent; parent; parent = parent.parent) yield parent;
};

const inside = (node: SyntaxNode, outer: SyntaxNode) =>
  node.from >= outer.from && node.to <= outer.to;

/** The name a chain starts from: `order` for `order.items[0]!.id`. */
function rootOf(node: SyntaxNode | null): SyntaxNode | undefined {
  if (!node) return undefined;
  if (node.name === "VariableName" || node.name === "VariableDefinition") return node;
  return ["MemberExpression", "PostfixExpression", "ParenthesizedExpression"].includes(node.name)
    ? rootOf(
        node.name === "ParenthesizedExpression" ? node.firstChild!.nextSibling : node.firstChild,
      )
    : undefined;
}

/** Each name a part of the code assigns, counts, deletes from or changes in place. */
function changesIn(scope: SyntaxNode, source: Source) {
  const changes: { name: string; node: SyntaxNode }[] = [];
  const add = (target: SyntaxNode | null, node: SyntaxNode) => {
    const root = rootOf(target);
    if (root) changes.push({ name: source.of(root), node });
  };
  for (const node of findAll(scope, () => true)) {
    switch (node.name) {
      case "AssignmentExpression": {
        const target = node.firstChild;
        // `[a, b] = …`: the grammar names definitions there what are assignments.
        if (target && target.name.endsWith("Pattern")) {
          for (const one of findAll(target, (each) => each.name === "VariableDefinition")) {
            add(one, node);
          }
        } else add(target, node);
        break;
      }
      case "UnaryExpression":
        if (/^(\+\+|--|delete\b)/.test(source.of(node))) add(node.lastChild, node);
        break;
      case "PostfixExpression":
        // `x++`, not `x!`.
        if (node.lastChild?.name === "ArithOp") add(node.firstChild, node);
        break;
      case "CallExpression": {
        const callee = node.firstChild;
        const method = callee?.name === "MemberExpression" ? callee.lastChild : null;
        if (method && CHANGING.has(source.of(method))) add(callee, node);
        break;
      }
    }
  }
  return changes;
}

/** Whether a `return`, a `throw` or a `break` in the loop can end it. */
function canLeave(loop: SyntaxNode, body: SyntaxNode) {
  return findAll(body, (node) =>
    ["BreakStatement", "ContinueStatement", "ReturnStatement", "ThrowStatement"].includes(
      node.name,
    ),
  ).some((leave) => {
    // Out of a function of the body (a group, a step), a throw still reaches the loop.
    if (leave.name === "ThrowStatement") return true;
    // A label names another loop: taken as a way out rather than followed.
    if (leave.getChild("Label")) return true;
    if (leave.name === "ContinueStatement") return false;
    for (const parent of ancestorsOf(leave)) {
      if (FUNCTIONS.has(parent.name)) return false;
      if (leave.name === "BreakStatement") {
        const taken = ["ForStatement", "WhileStatement", "DoStatement", "SwitchStatement"];
        if (taken.includes(parent.name)) return parent.from === loop.from && parent.to === loop.to;
      }
      if (parent.from === loop.from && parent.to === loop.to) break;
    }
    return true;
  });
}

/** What the loop is read against: the names `run` declares and the constants of the file. */
function reading(run: SyntaxNode, source: Source) {
  const changes = changesIn(run, source);
  const definitions = findAll(source.top, (node) => node.name === "VariableDefinition").filter(
    (node) => node.parent?.parent?.name !== "AssignmentExpression",
  );

  /** The declaration a name read at `node` refers to: the nearest block around it that has one. */
  const bindingOf = (name: string, node: SyntaxNode) => {
    const scopes = [...ancestorsOf(node)];
    for (const scope of scopes) {
      const found = definitions.find((definition) => {
        if (source.of(definition) !== name) return false;
        for (const parent of ancestorsOf(definition)) {
          if (
            ["Block", "ForStatement", "Script"].includes(parent.name) ||
            FUNCTIONS.has(parent.name)
          ) {
            return (
              parent.from === scope.from && parent.to === scope.to && parent.name === scope.name
            );
          }
        }
        return false;
      });
      if (found) return found;
    }
    return undefined;
  };

  /** The value of an expression that is the same at every turn and known from the code alone. */
  const valueOf = (node: SyntaxNode | null | undefined, depth = 0): Known => {
    if (!node || depth > 8) return UNKNOWN;
    switch (node.name) {
      case "BooleanLiteral":
      case "Number":
      case "String":
        return source.literal(node) ?? UNKNOWN;
      case "null":
        return null;
      case "ParenthesizedExpression":
        return valueOf(node.firstChild?.nextSibling, depth + 1);
      case "UnaryExpression": {
        const operator = source.of(node.firstChild!);
        const value = valueOf(node.lastChild, depth + 1);
        if (value === UNKNOWN) return UNKNOWN;
        if (operator === "!") return !value;
        return operator === "-" && typeof value === "number" ? -value : UNKNOWN;
      }
      case "BinaryExpression": {
        const [left, operator, right] = children(node);
        if (!left || !operator || !right) return UNKNOWN;
        return combine(source.of(operator), valueOf(left, depth + 1), () =>
          valueOf(right, depth + 1),
        );
      }
      case "VariableName": {
        const name = source.of(node);
        if (name === "undefined") return undefined;
        const binding = bindingOf(name, node);
        const declaration = binding?.parent;
        if (!binding || declaration?.name !== "VariableDeclaration") return UNKNOWN;
        // A constant, or a variable of `run` nothing ever assigns.
        const constant = source.of(declaration.firstChild!) === "const";
        if (!constant && (!inside(declaration, run) || changes.some((one) => one.name === name))) {
          return UNKNOWN;
        }
        const equals = binding.nextSibling;
        const initial = equals?.name === "TypeAnnotation" ? equals.nextSibling : equals;
        return initial?.name === "Equals" ? valueOf(initial.nextSibling, depth + 1) : UNKNOWN;
      }
      default:
        return UNKNOWN;
    }
  };

  return { changes, bindingOf, valueOf };
}

function combine(operator: string, left: Known, readRight: () => Known): Known {
  if (operator === "&&" || operator === "||") {
    const right = readRight();
    // One side alone settles it: `x || true`, `false && x`.
    const settles = operator === "||";
    if (left !== UNKNOWN && Boolean(left) === settles) return left;
    if (right !== UNKNOWN && Boolean(right) === settles) return right;
    return left === UNKNOWN || right === UNKNOWN ? UNKNOWN : right;
  }
  const right = readRight();
  if (left === UNKNOWN || right === UNKNOWN) return UNKNOWN;
  if (operator === "===") return left === right;
  if (operator === "!==") return left !== right;
  if (typeof left !== "number" || typeof right !== "number") return UNKNOWN;
  switch (operator) {
    case "<":
      return left < right;
    case "<=":
      return left <= right;
    case ">":
      return left > right;
    case ">=":
      return left >= right;
    case "+":
      return left + right;
    case "-":
      return left - right;
    case "*":
      return left * right;
    default:
      return UNKNOWN;
  }
}

/** Whether a loop of `run` can never end, and why. */
export function endlessLoop(
  loop: SyntaxNode,
  run: SyntaxNode,
  source: Source,
): Endless | undefined {
  // `for…of` and `for…in` end with their list.
  if (loop.getChild("ForOfSpec") ?? loop.getChild("ForInSpec")) return undefined;
  const spec = loop.getChild("ForSpec");
  const condition = loop.name === "ForStatement" ? forCondition(spec) : parenthesized(loop);
  const body = loop.getChild("Block") ?? loop.lastChild;
  if (!body || canLeave(loop, body)) return undefined;
  // `for (;;)`.
  if (!condition) return loop.name === "ForStatement" ? "always" : undefined;

  const { changes, bindingOf, valueOf } = reading(run, source);
  const value = valueOf(condition);
  if (value !== UNKNOWN) return value ? "always" : undefined;

  if (findAll(condition, (node) => MOVING.has(node.name)).length > 0) return undefined;
  const reads = findAll(condition, (node) => node.name === "VariableName").filter(
    (node) => source.of(node) !== "undefined",
  );
  if (reads.length === 0) return undefined;
  // `while (--left > 0)` moves itself.
  if (changes.some((one) => inside(one.node, condition))) return undefined;
  // What the loop runs at each turn: its condition, its body and the step of a `for`.
  const turn = (node: SyntaxNode) =>
    inside(node, body) || (spec !== null && inside(node, spec) && node.from > condition.to);
  for (const read of reads) {
    const name = source.of(read);
    const binding = bindingOf(name, read);
    // An import or a global may change by itself.
    if (!binding || !inside(binding, run)) return undefined;
    for (const change of changes) {
      if (change.name !== name) continue;
      if (turn(change.node)) return undefined;
      // A function of `run` that assigns it may be called by the loop.
      for (const parent of ancestorsOf(change.node)) {
        if (parent.from <= run.from) break;
        if (FUNCTIONS.has(parent.name)) return undefined;
      }
    }
    // An object read by a field: a method of it (`page.next()`), or whoever it is handed to, in
    // the loop or in a function of `run`, may change it.
    if (read.parent?.name !== "MemberExpression") continue;
    const reached = (node: SyntaxNode) =>
      turn(node) ||
      [...ancestorsOf(node)].some((one) => FUNCTIONS.has(one.name) && inside(one, run));
    const called = findAll(run, (node) => node.name === "CallExpression").some((node) => {
      const callee = node.firstChild;
      const on = callee?.name === "MemberExpression" ? rootOf(callee) : undefined;
      return reached(node) && on !== undefined && source.of(on) === name;
    });
    const handed = findAll(run, (node) => node.name === "VariableName").some(
      (node) =>
        source.of(node) === name && node.parent?.name !== "MemberExpression" && reached(node),
    );
    if (called || handed) return undefined;
  }
  return "unchanged";
}
