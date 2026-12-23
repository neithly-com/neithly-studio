import {
  type DbCondition,
  type DbConditionGroup,
  type DbConnective,
  MAX_GROUP_DEPTH,
  type WhereLayout,
} from "@repo/element-index";

// What a drag and drop does to the conditions of a Where, apart from the screen: where an item may
// go, and the layout the writer is asked for. The writer checks it again (`arrange`).

/** A level of conditions: the `where` or one of its groups. */
export type Level = { connective: DbConnective; conditions: (DbCondition | DbConditionGroup)[] };

/** The conditions of the level at `path` among the groups, from the `where` down. */
export function levelAt(root: Level, path: readonly number[]): Level | undefined {
  let level: Level | undefined = root;
  for (const place of path) {
    const held: DbCondition | DbConditionGroup | undefined = level?.conditions[place];
    level = held && "conditions" in held ? held : undefined;
  }
  return level;
}

export const samePath = (a: readonly number[] | undefined, b: readonly number[]) =>
  (a ?? []).length === b.length && (a ?? []).every((place, at) => place === b[at]);

/** How many levels of groups a level holds, itself included: a group alone is 1. */
export const groupsDeep = (level: Level): number =>
  1 + Math.max(0, ...level.conditions.map((item) => ("conditions" in item ? groupsDeep(item) : 0)));

/** The layout of a level as it stands: each condition where it is, to be moved by a drop. */
export function layoutOf(level: Level, path: number[]): WhereLayout {
  return {
    connective: level.connective,
    items: level.conditions.map((item, at) =>
      "conditions" in item ? layoutOf(item, [...path, at]) : { from: [...path, at] },
    ),
  };
}

/**
 * The conditions with the item at `from` (the places of its groups, then its own) moved to sit at
 * `index` among those of the level at `to`: a layout for the writer; undefined when it would go
 * into itself, nowhere new, or deeper than the groups go.
 */
export function moved(
  root: Level,
  from: readonly number[],
  to: readonly number[],
  index: number,
): WhereLayout | undefined {
  const layout = layoutOf(root, []);
  const level = (path: readonly number[]) => {
    let at: WhereLayout | undefined = layout;
    for (const place of path) {
      const held: WhereLayout | { from: number[] } | undefined = at?.items[place];
      at = held && "items" in held ? held : undefined;
    }
    return at;
  };
  const source = level(from.slice(0, -1));
  const target = level(to);
  const item = source?.items[from.at(-1) ?? -1];
  const held = levelAt(root, from);
  if (!source || !target || !item) return undefined;
  // Into itself: the target is the group moved, or inside it.
  if (held && from.every((place, at) => to[at] === place)) return undefined;
  // A group brings its own groups: all of them must still fit.
  const height = held ? groupsDeep(held) : 0;
  if (to.length + height > MAX_GROUP_DEPTH) return undefined;
  const same = source === target;
  const before = from.at(-1) as number;
  source.items.splice(before, 1);
  target.items.splice(same && before < index ? index - 1 : index, 0, item);
  return same && (before === index || before + 1 === index) ? undefined : layout;
}
