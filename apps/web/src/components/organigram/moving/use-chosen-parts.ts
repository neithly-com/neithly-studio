import type { Edit, OutlineNode, PartPlace } from "@repo/element-index";
import { useState } from "react";

import { partsBetween, spotOf } from "#src/components/organigram/moving/places";
import { nodeId } from "#src/components/organigram/outline-words";
import type { MakeEdit } from "#src/components/organigram/part-settings";
import { useToast } from "#src/lib/toasts";

// What the menu of a right click and the drag do to parts that exist (#1106): chosen together with
// Shift, put in a new block, taken out of theirs, moved, or their block taken off.

/** A block parts are put in. */
export type Wrapping = "transaction" | "try" | "group";

/** What moves the parts of a workflow. */
export type Moves = ReturnType<typeof useChosenParts>;

const start = (node: OutlineNode) => node.at.from;

/** The first and last of parts that follow each other, as an edit names them. */
const rangeOf = (parts: OutlineNode[]) => {
  const [first] = parts;
  const last = parts.at(-1);
  if (!first || !last) return undefined;
  return first === last ? { at: start(first) } : { at: start(first), last: start(last) };
};

export function useChosenParts({
  outline,
  chosen,
  onClose,
  onEdit,
  onCheck,
  closeNotice,
  route,
}: {
  /** The outline as last read. */
  outline: OutlineNode[] | undefined;
  /** The part whose drawer is open: Shift and a click choose from it. */
  chosen: OutlineNode | undefined;
  /** Closes the drawer: it holds one part, not several. */
  onClose: () => void;
  onEdit: MakeEdit;
  /** What an edit would do, nothing written. */
  onCheck: (edit: Edit) => "same" | "moves" | { refused: string };
  /** The name of the button that closes a notice. */
  closeNotice: string;
  /** In a controller: where the route the parts are of starts, which its `run` is. */
  route?: number | undefined;
}) {
  // By their ids: a part that goes, or whose key changes, ends the choice.
  const [ends, setEnds] = useState<{ from: string; to: string }>();
  const parts = outline && ends ? partsBetween(outline, ends.from, ends.to) : [];
  const [refusal, setRefusal] = useState<string>();
  useToast(
    "parts-not-moved",
    refusal === undefined
      ? undefined
      : {
          text: refusal,
          tone: "error",
          closeLabel: closeNotice,
          onClose: () => setRefusal(undefined),
        },
  );

  const clear = () => setEnds(undefined);
  const write = async (edit: Edit) => {
    setRefusal(undefined);
    const refused = await onEdit(edit);
    if (refused === undefined) clear();
    else setRefusal(refused);
  };
  // The start and the end of `run` are those of the route, where a controller holds several.
  const placed = (place: PartPlace): PartPlace =>
    route !== undefined && "first" in place && place.first === "run"
      ? { first: "run", route }
      : route !== undefined && "last" in place
        ? { last: "run", route }
        : place;
  const moving = (moved: OutlineNode[], place: PartPlace): Edit | undefined => {
    const range = rangeOf(moved);
    return range && { kind: "move", ...range, place: placed(place) };
  };

  return {
    /** The parts chosen with Shift, in the order of the code. */
    parts,
    /** Their ids, for the views to show them chosen. */
    ids: new Set(parts.map(nodeId)),
    clear,
    /** Shift and a click: from the part chosen before to this one, when one list holds both. */
    extend: (node: OutlineNode) => {
      if (!outline || !spotOf(outline, nodeId(node))) return;
      const from = parts.length > 0 ? ends?.from : chosen && nodeId(chosen);
      const to = nodeId(node);
      const joined = from !== undefined && partsBetween(outline, from, to).length > 0;
      setEnds({ from: joined ? from : to, to });
      if (chosen) onClose();
    },
    /** The parts a gesture on one acts on: those chosen with it, or it alone. */
    with: (node: OutlineNode) =>
      parts.some((part) => nodeId(part) === nodeId(node)) ? parts : [node],
    spotOf: (node: OutlineNode) => outline && spotOf(outline, nodeId(node)),
    wrap: (wrapped: OutlineNode[], block: Wrapping) => {
      const range = rangeOf(wrapped);
      if (!range) return;
      void write(
        block === "try"
          ? { kind: "wrap", ...range, in: block }
          : // The names the add menu gives them, numbered when the workflow has them already.
            {
              kind: "wrap",
              ...range,
              in: block,
              key: block === "transaction" ? "save" : "group",
            },
      );
    },
    unwrap: (block: OutlineNode) => void write({ kind: "unwrap", at: start(block) }),
    move: (moved: OutlineNode[], place: PartPlace) => {
      const edit = moving(moved, place);
      if (edit) void write(edit);
    },
    /** What a move would do. */
    check: (moved: OutlineNode[], place: PartPlace) => {
      const edit = moving(moved, place);
      return edit ? onCheck(edit) : "same";
    },
  };
}
