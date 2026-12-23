import type { FluxChains } from "./chains";
import { eventKey, type FluxEvent, type FluxGraph, type FluxRow } from "./graph";

/**
 * A box of the graph: what starts a workflow (its route, its schedule), a workflow, an event. Its
 * key is that of `?sel` for a workflow and an event; a start is chosen by its workflow.
 */
export type GraphNode =
  | { kind: "start"; key: string; row: FluxRow }
  | { kind: "workflow"; key: string; row: FluxRow }
  | { kind: "event"; key: string; event: FluxEvent };

/**
 * A line of the graph: a start or an event that starts a workflow, a workflow that emits an event,
 * or an event that unblocks a workflow waiting for it (dashed).
 */
export type GraphEdge = {
  key: string;
  from: string;
  to: string;
  kind: "starts" | "emits" | "unblocks";
};

export type PlacedNode = {
  node: GraphNode;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type GraphLayout = {
  nodes: PlacedNode[];
  edges: GraphEdge[];
  width: number;
  height: number;
};

/** The height of each kind of box, the room between two columns and between two boxes. */
export const HEIGHT = { start: 32, workflow: 52, event: 32 } as const;
const COLUMN_GAP = 56;
const ROW_GAP = 20;
/** The narrowest and the widest a box is; past that, its text wraps. */
const MIN_WIDTH = 128;
const MAX_WIDTH = 320;
/** The smallest a target a finger hits is. */
const TOUCH = 44;

/**
 * How wide a box needs to be for its text, guessed from its length: the layout is made before
 * anything is drawn. Generous (a monospaced character of the 12–13 px used is about 7.5–8 px), so
 * the text fits; a guess too short wraps the text inside its box rather than out of it.
 */
function widthOf(node: GraphNode): number {
  const mono = (text: string, size: number) => text.length * size;
  let width: number;
  if (node.kind === "event") {
    // The arrow in of an event from outside, before its icon.
    width = (node.event.emitters.length === 0 ? 76 : 56) + mono(node.event.name, 7.8);
  } else if (node.kind === "workflow") {
    // Under the name, the slug, after the « suspended » badge of a workflow turned off.
    const badge = node.row.disabled ? 84 : 0;
    width = 44 + Math.max(mono(node.row.name, 7.4), mono(node.row.slug, 7.6) + 40 + badge);
  } else {
    const origin = node.row.origin;
    width =
      origin?.type === "http" && origin.method && origin.path
        ? 76 + mono(origin.path, 7.8)
        : 48 + mono(node.row.trigger, 7.4);
  }
  return Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)));
}

/**
 * The Flux as a graph (mockup A of the Flux, 2026-12-21): what starts each workflow on the left,
 * then each workflow after what starts it, each event after what emits it, from left to right; a
 * workflow waiting for an event is joined to it by a dashed line. A column per step from the
 * starts (the longest path, a loop of events cut where it closes), and in each column the boxes in
 * the order of the chains, each as level as it can be with what leads to it, so that a chain reads
 * on one line.
 */
export function graphLayout(
  graph: FluxGraph,
  model: FluxChains,
  {
    scale = 1,
    coarse = false,
  }: {
    /** The size of the text against 16 px: a larger text makes larger boxes. */
    scale?: number;
    /** A touch screen: every box is at least 44 px tall, to be hit by a finger. */
    coarse?: boolean;
  } = {},
): GraphLayout {
  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const add = (node: GraphNode) => {
    if (!nodes.has(node.key)) {
      nodes.set(node.key, node);
    }
  };
  const link = (from: string, to: string, kind: GraphEdge["kind"]) =>
    edges.push({ key: `${kind}:${from}>${to}`, from, to, kind });

  // In the order of the chains: the order of the columns comes from it.
  const rows = [
    ...new Set([...model.chains.flatMap((chain) => chain.rows), ...graph.rows.values()]),
  ];
  for (const row of rows) {
    if (!row.listens) {
      add({ kind: "start", key: `start:${row.key}`, row });
    }
    add({ kind: "workflow", key: row.key, row });
  }
  for (const event of graph.events) {
    add({ kind: "event", key: eventKey(event.name), event });
  }
  for (const row of rows) {
    if (!row.listens) {
      link(`start:${row.key}`, row.key, "starts");
    }
  }
  for (const event of graph.events) {
    const key = eventKey(event.name);
    for (const row of event.emitters) link(row.key, key, "emits");
    for (const row of event.listeners) link(key, row.key, "starts");
    for (const row of event.waiters) link(key, row.key, "unblocks");
  }

  const order = [...nodes.keys()];
  const forward = edges.filter((edge) => edge.kind !== "unblocks");
  const out = new Map<string, GraphEdge[]>();
  const into = new Map<string, GraphEdge[]>();
  for (const edge of forward) {
    out.set(edge.from, [...(out.get(edge.from) ?? []), edge]);
  }

  // The lines that close a loop, found depth first from the starts: left out of the columns.
  const back = new Set<string>();
  const state = new Map<string, "open" | "done">();
  const visit = (key: string) => {
    state.set(key, "open");
    for (const edge of out.get(key) ?? []) {
      const seen = state.get(edge.to);
      if (seen === "open") {
        back.add(edge.key);
      } else if (!seen) {
        visit(edge.to);
      }
    }
    state.set(key, "done");
  };
  const roots = order.filter((key) => !forward.some((edge) => edge.to === key));
  for (const key of [...roots, ...order]) {
    if (!state.has(key)) visit(key);
  }
  const kept = forward.filter((edge) => !back.has(edge.key));
  for (const edge of kept) {
    into.set(edge.to, [...(into.get(edge.to) ?? []), edge]);
  }

  // Its column: one past the furthest of what leads to it, and not before its floor.
  const floor = new Map<string, number>();
  let column = new Map<string, number>();
  const columnOf = (key: string): number => {
    const known = column.get(key);
    if (known !== undefined) return known;
    column.set(key, 0);
    const value = Math.max(
      floor.get(key) ?? 0,
      Math.max(-1, ...(into.get(key) ?? []).map((edge) => columnOf(edge.from))) + 1,
    );
    column.set(key, value);
    return value;
  };
  for (const key of order) columnOf(key);
  // An event from outside that a workflow waits for stands just before that workflow, its own
  // listeners after it, rather than at the far left with a dashed line across the whole graph.
  for (const edge of edges) {
    if (edge.kind === "unblocks" && !into.has(edge.from)) {
      const wanted = column.get(edge.to)! - 1;
      floor.set(edge.from, Math.min(floor.get(edge.from) ?? wanted, wanted));
    }
  }
  if (floor.size > 0) {
    column = new Map();
    for (const key of order) columnOf(key);
  }

  const count = Math.max(0, ...column.values()) + 1;
  const columns: string[][] = Array.from({ length: count }, () => []);
  for (const key of order) columns[column.get(key)!]!.push(key);

  const width = new Map(order.map((key) => [key, Math.round(widthOf(nodes.get(key)!) * scale)]));
  const height = (key: string) => {
    const tall = Math.round(HEIGHT[nodes.get(key)!.kind] * scale);
    return coarse ? Math.max(TOUCH, tall) : tall;
  };
  const lefts: number[] = [];
  const widths = columns.map((keys) => Math.max(0, ...keys.map((key) => width.get(key)!)));
  let left = 0;
  for (const wide of widths) {
    lefts.push(left);
    left += wide + COLUMN_GAP;
  }

  // Each box as level as it can be with those it is joined to, below the one above it.
  const middle = new Map<string, number>();
  const place = (keys: string[], wanted: (key: string) => number | undefined) => {
    let bottom = -ROW_GAP;
    for (const key of keys) {
      const half = height(key) / 2;
      const want = wanted(key);
      const top = Math.max(bottom + ROW_GAP, want === undefined ? 0 : want - half);
      middle.set(key, top + half);
      bottom = top + height(key);
    }
  };
  const mean = (values: number[]) =>
    values.length === 0 ? undefined : values.reduce((sum, value) => sum + value, 0) / values.length;
  const fromBefore = (key: string) =>
    mean((into.get(key) ?? []).map((edge) => middle.get(edge.from)!));
  const fromAfter = (key: string) =>
    mean(
      (out.get(key) ?? [])
        .filter((edge) => !back.has(edge.key))
        .map((edge) => middle.get(edge.to)!)
        .filter((value) => value !== undefined),
    ) ?? middle.get(key);
  // In each column, the boxes in the order of what leads to them, so that lines cross less.
  for (const [index, keys] of columns.entries()) {
    if (index > 0) {
      const rank = new Map(keys.map((key, at) => [key, fromBefore(key) ?? 1e9 + at]));
      keys.sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0));
    }
    place(keys, index === 0 ? () => undefined : fromBefore);
  }
  // Then what nothing leads to (a start, an event from outside) goes level with what it starts.
  // Nothing else moves back: a box can only be pushed down, so levelling a workflow with an event
  // that several emit opened a hole above it, in the middle of the flows (feedback of 2026-12-22).
  for (const keys of columns) {
    place(keys, (key) => (into.has(key) ? middle.get(key) : fromAfter(key)));
  }

  const placed: PlacedNode[] = order.map((key) => ({
    node: nodes.get(key)!,
    x: lefts[column.get(key)!]!,
    y: middle.get(key)! - height(key) / 2,
    // Every box of a column as wide as the widest: the arrows leave them from one line.
    width: widths[column.get(key)!]!,
    height: height(key),
  }));
  return {
    nodes: placed,
    edges,
    width: Math.max(0, left - COLUMN_GAP),
    height: Math.max(0, ...placed.map((item) => item.y + item.height)),
  };
}
