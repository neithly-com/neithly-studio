import type { SyntaxNode } from "@lezer/common";

import { Source, children } from "./syntax";

/** The comparisons a condition form offers, as JavaScript writes them. */
export const COMPARISONS = ["===", "!==", ">", ">=", "<", "<="] as const;
export type Comparison = (typeof COMPARISONS)[number];

/**
 * What a condition says of one side alone: that it is true (`paid`) or false (`!paid`), as the If
 * of the feedback reads `!jardinier.actif` (#518). Only a name or a path of names is read so: a
 * call or a sum alone stays in the code.
 */
export const TESTS = ["truthy", "falsy"] as const;
export type Test = (typeof TESTS)[number];

/** `order.total >= 100`: two sides, as code, and how they compare; one side for a test. */
export type ConditionLeaf =
  | { left: string; operator: Comparison; right: string }
  | { left: string; operator: Test };

/** Whether the operator of a condition compares two sides, or tests one. */
export const comparesTwo = (
  leaf: ConditionLeaf,
): leaf is Extract<ConditionLeaf, { operator: Comparison }> => "right" in leaf;

/** Conditions joined by `&&` (and) or `||` (or); a group in a group is one in parentheses. */
export interface ConditionGroup<TLeaf extends object = ConditionLeaf> {
  connective: "and" | "or";
  items: (TLeaf | ConditionGroup<TLeaf>)[];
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
 * A condition as a form says it (#518): comparisons of two pieces of code, or a name tested true
 * or false, joined by and or or, in groups; `true`, the condition of a new If, is a group with
 * nothing in it. Undefined for any other expression (a call, a value alone): that one is written
 * in the Code view only, so the form never rewrites what it does not understand.
 */
export function conditionTree(condition: string): ConditionGroup | undefined {
  if (condition.trim() === "true") return { connective: "and", items: [] };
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
  if (isPath(source, node)) return { left: source.of(node).trim(), operator: "truthy" };
  if (node.name === "UnaryExpression") {
    const [op, operand] = children(node);
    if (op && source.of(op) === "!" && operand && isPath(source, operand)) {
      return { left: source.of(operand).trim(), operator: "falsy" };
    }
    return undefined;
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

/** `paid` or `order.customer.active`: a name, or names joined by dots, nothing computed. */
function isPath(source: Source, node: SyntaxNode): boolean {
  return (
    (node.name === "VariableName" || node.name === "MemberExpression") &&
    /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/.test(source.of(node).trim())
  );
}

/** The code of a tree: a group inside another in parentheses, as the formatter keeps them. */
export function writeCondition(group: ConditionGroup): string {
  // A group emptied of its conditions is always true, as a new If starts.
  if (group.items.length === 0) return "true";
  const join = group.connective === "and" ? " && " : " || ";
  return group.items
    .map((item) =>
      "items" in item
        ? item.items.length === 1
          ? writeCondition(item)
          : `(${writeCondition(item)})`
        : writeLeaf(item),
    )
    .join(join);
}

function writeLeaf(leaf: ConditionLeaf): string {
  const left = operand(leaf.left);
  if (!comparesTwo(leaf)) return leaf.operator === "truthy" ? left : `!${left}`;
  return `${left} ${leaf.operator} ${operand(leaf.right)}`;
}

/**
 * A side as an operand: in parentheses when it holds an operator of its own (an expression typed
 * in the form), which would otherwise bind with the comparison around it: « is false » on
 * `a === b` would write `!a === b`, and `a || b` compared with 1 `a || b === 1`.
 */
function operand(side: string): string {
  return binds(side) ? `(${side})` : side;
}

/** Whether a side has an operator outside its brackets and strings: `a + 1`, `a ?? b`, `x in y`. */
function binds(side: string): boolean {
  const code = side.trim();
  let depth = 0;
  let quote: string | undefined;
  // What is outside every bracket and string, a space in place of each.
  let plain = "";
  for (let index = 0; index < code.length; index += 1) {
    const char = code[index]!;
    if (quote) {
      if (char === "\\") index += 1;
      else if (char === quote) quote = undefined;
    } else if (char === '"' || char === "'" || char === "`") {
      quote = char;
      if (depth === 0) plain += " ";
    } else if ("([{".includes(char)) {
      if (depth === 0) plain += " ";
      depth += 1;
    } else if (")]}".includes(char)) {
      depth -= 1;
    } else if (depth === 0) {
      plain += char;
    }
  }
  // A sign or a ! before the first operand binds tighter than any comparison; `?.` is no operator.
  const rest = plain.replace(/^[\s!+-]+/, "").replaceAll("?.", ".");
  return /[-+*/%<>=!&|?:,]/.test(rest) || /\s(?:in|instanceof)\s/.test(` ${rest} `);
}

/**
 * The deepest the tree goes in the form, the root counted: three groups in each other under it,
 * as in the filter of a read (`MAX_GROUP_DEPTH`, #517). More is written in the Code view.
 */
export const MAX_CONDITION_DEPTH = 4;

/** How deep a tree goes: a group of conditions is 1, one with a group in it 2. */
export function conditionDepth<TLeaf extends object>(item: TLeaf | ConditionGroup<TLeaf>): number {
  return "items" in item ? 1 + Math.max(0, ...item.items.map(conditionDepth)) : 0;
}

/** The item of a tree at `path`, a list of indexes from its root. */
export function conditionAt<TLeaf extends object>(
  group: ConditionGroup<TLeaf>,
  path: readonly number[],
): TLeaf | ConditionGroup<TLeaf> | undefined {
  let item: TLeaf | ConditionGroup<TLeaf> | undefined = group;
  for (const index of path) {
    if (!item || !("items" in item)) return undefined;
    item = item.items[index];
  }
  return item;
}

function withItems<TLeaf extends object>(
  group: ConditionGroup<TLeaf>,
  path: readonly number[],
  change: (items: (TLeaf | ConditionGroup<TLeaf>)[]) => void,
): ConditionGroup<TLeaf> {
  if (path.length === 0) {
    const items = [...group.items];
    change(items);
    return { ...group, items };
  }
  const [index, ...rest] = path;
  const items = [...group.items];
  const child = items[index!];
  if (child && "items" in child) items[index!] = withItems(child, rest, change);
  return { ...group, items };
}

/**
 * The tree with the item at `from` moved to sit at `to`: its place among the items of the group
 * `to` names, as it is before the move. Not into itself, nor deeper than the form draws; the tree
 * as it was then (undefined).
 */
export function moveCondition<TLeaf extends object>(
  group: ConditionGroup<TLeaf>,
  from: readonly number[],
  to: readonly number[],
): ConditionGroup<TLeaf> | undefined {
  const moving = conditionAt(group, from);
  if (!moving || from.length === 0 || to.length === 0) return undefined;
  // Into itself: its own path is the start of the target's.
  if (from.every((index, at) => to[at] === index) && to.length >= from.length) return undefined;
  const target = [...to];
  const depth = from.length - 1;
  // Taken out first: an item before the target in the same group moves the target up by one.
  if (
    target.length > depth &&
    from.slice(0, depth).every((index, at) => target[at] === index) &&
    from[depth]! < target[depth]!
  ) {
    target[depth] = target[depth]! - 1;
  }
  const without = withItems(group, from.slice(0, -1), (items) => {
    items.splice(from.at(-1)!, 1);
  });
  const moved = withItems(without, target.slice(0, -1), (items) => {
    items.splice(target.at(-1)!, 0, moving);
  });
  return conditionDepth(moved) > MAX_CONDITION_DEPTH ? undefined : moved;
}
