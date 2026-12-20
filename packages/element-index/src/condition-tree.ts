import type { SyntaxNode } from "@lezer/common";

import { Source, children } from "./syntax";

/** The comparisons a condition form offers, as JavaScript writes them. */
export const COMPARISONS = ["===", "!==", ">", ">=", "<", "<="] as const;
export type Comparison = (typeof COMPARISONS)[number];

/** `order.total >= 100`: two sides, as code, and how they compare. */
export interface ConditionLeaf {
  left: string;
  operator: Comparison;
  right: string;
}

/** Conditions joined by `&&` (and) or `||` (or); a group in a group is one in parentheses. */
export interface ConditionGroup {
  connective: "and" | "or";
  items: (ConditionLeaf | ConditionGroup)[];
}

const JS: Record<string, Comparison> = {
  "===": "===",
  "==": "===",
  "!==": "!==",
  "!=": "!==",
  ">": ">",
  ">=": ">=",
  "<": "<",
  "<=": "<=",
};

/**
 * A condition as a form says it (#518): comparisons of two pieces of code, joined by and or or,
 * in groups. Undefined for any other expression (a call, a `!x`, a value alone): that one is
 * written in the Code view only, so the form never rewrites what it does not understand.
 */
export function conditionTree(condition: string): ConditionGroup | undefined {
  const source = new Source(`(${condition});`);
  const outer = source.top.firstChild?.firstChild;
  const inner = outer?.name === "ParenthesizedExpression" ? children(outer)[0] : undefined;
  if (!inner || inner.to !== outer!.to - 1) return undefined;
  let broken = false;
  source.top.cursor().iterate((child) => {
    if (child.type.isError) broken = true;
  });
  if (broken) return undefined;
  const read = parsed(source, inner);
  if (!read) return undefined;
  return "items" in read ? read : { connective: "and", items: [read] };
}

function logic(source: Source, node: SyntaxNode) {
  const [left, operator, right] = children(node);
  if (node.name !== "BinaryExpression" || operator?.name !== "LogicOp") return undefined;
  const op = source.of(operator);
  return (op === "&&" || op === "||") && left && right
    ? { op: op === "&&" ? ("and" as const) : ("or" as const), left, right }
    : undefined;
}

function parsed(source: Source, node: SyntaxNode): ConditionLeaf | ConditionGroup | undefined {
  if (node.name === "ParenthesizedExpression") {
    const [inside] = children(node);
    return inside ? parsed(source, inside) : undefined;
  }
  const joined = logic(source, node);
  if (joined) {
    // `a && b && c` is one group of three: the chain on the left is flattened.
    const flat = (
      side: SyntaxNode,
      first: boolean,
    ): (ConditionLeaf | ConditionGroup)[] | undefined => {
      const again = logic(source, side);
      if (first && again?.op === joined.op && side.name !== "ParenthesizedExpression") {
        const before = flat(again.left, true);
        const after = parsed(source, again.right);
        return before && after ? [...before, after] : undefined;
      }
      const one = parsed(source, side);
      return one ? [one] : undefined;
    };
    const left = flat(joined.left, true);
    const right = parsed(source, joined.right);
    return left && right ? { connective: joined.op, items: [...left, right] } : undefined;
  }
  const [left, operator, right] = children(node);
  if (node.name !== "BinaryExpression" || operator?.name !== "CompareOp" || !left || !right) {
    return undefined;
  }
  const comparison = JS[source.of(operator)];
  return comparison
    ? { left: source.of(left).trim(), operator: comparison, right: source.of(right).trim() }
    : undefined;
}

/** The code of a tree: a group inside another in parentheses, as the formatter keeps them. */
export function writeCondition(group: ConditionGroup): string {
  const join = group.connective === "and" ? " && " : " || ";
  return group.items
    .map((item) =>
      "items" in item
        ? item.items.length === 1
          ? writeCondition(item)
          : `(${writeCondition(item)})`
        : `${item.left} ${item.operator} ${item.right}`,
    )
    .join(join);
}
