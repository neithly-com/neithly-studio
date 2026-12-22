import type { OutlineNode } from "@repo/element-index";

import { nodeId } from "#src/components/organigram/outline-words";

// Where the parts of a workflow are among each other, for what moves them (#1106).

/** A part in the list it follows others in, and the block that holds the list; none in `run`. */
export interface Spot {
  list: OutlineNode[];
  index: number;
  block: OutlineNode | undefined;
}

/** The lists of parts a part holds; not what undoes a step, which goes only in the code. */
function listsIn(node: OutlineNode): OutlineNode[][] {
  switch (node.kind) {
    case "group":
    case "transaction":
    case "for":
      return [node.body];
    case "try":
      return [node.try, node.catch, node.finally];
    case "if":
      return [node.whenTrue, node.whenFalse];
    case "switch":
      return node.cases.map((one) => one.body);
    default:
      return [];
  }
}

/** Where a part is, by its id; none for a part that does not move (what undoes a step). */
export function spotOf(outline: OutlineNode[], id: string, block?: OutlineNode): Spot | undefined {
  const index = outline.findIndex((node) => nodeId(node) === id);
  if (index >= 0) return { list: outline, index, block };
  for (const node of outline) {
    for (const list of listsIn(node)) {
      const found = spotOf(list, id, node);
      if (found) return found;
    }
  }
  return undefined;
}

/** The parts from one to another of the same list, in the order of the code; none elsewhere. */
export function partsBetween(outline: OutlineNode[], one: string, other: string): OutlineNode[] {
  const start = spotOf(outline, one);
  const end = spotOf(outline, other);
  if (!start || !end || start.list !== end.list) return [];
  return start.list.slice(Math.min(start.index, end.index), Math.max(start.index, end.index) + 1);
}
