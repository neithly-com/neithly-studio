import type { OutlineNode, PartPlace } from "@repo/element-index";
import {
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import type { Moves } from "#src/components/organigram/moving/use-chosen-parts";
import { findChosen, nodeId } from "#src/components/organigram/outline-words";
import { pressToDrag } from "#src/lib/ui/press-to-drag";
import { cn } from "#src/lib/utils";

// The parts of the pile and of the organigramme, moved by dragging them (#1106), and chosen
// together with Shift and a click. Pointer events, not the drag of the browser: a part is a button,
// which Firefox does not drag, and the reason of a refusal follows the pointer.
//
// The views say where things are in the page: `data-part`, a part with what it holds; `data-drop`,
// where one can go (the place of its « + »); `data-frame` or `data-row`, what is lit of a block.

/** How far the pointer moves before a press is a drag, and how far from a place it still aims. */
const SLACK = 4;
const REACH = 120;
/** Near an edge of the view, it scrolls under the drag. */
const EDGE = 48;
const SCROLL_STEP = 12;
/** Where the pointer holds what it drags, from its corner. */
const HELD = { x: 24, y: 16 };

/** Where the parts would go: the line drawn there, and why they cannot. */
interface Target {
  place: PartPlace;
  line: { left: number; top: number; width: number };
  button: HTMLElement;
  refused: string | undefined;
}

interface Drag {
  parts: OutlineNode[];
  /** The reading they are of: their places in the text are wrong in another. */
  outline: OutlineNode[];
  /** What is dragged, in the page. */
  sources: HTMLElement[];
  x: number;
  y: number;
  target: Target | undefined;
}

/** The line a place draws: as wide as its row in the pile, as a node on a wire of the chart. */
function lineOf(button: HTMLElement) {
  const box = button.getBoundingClientRect();
  if (button.dataset.drop === "wire") {
    // A node is 300 px wide, at the zoom of the chart.
    const width = (300 * box.width) / (button.offsetWidth || box.width);
    return { left: box.left + box.width / 2 - width / 2, top: box.top + box.height / 2, width };
  }
  const top = button.dataset.drop === "empty" ? box.bottom : box.top + box.height / 2;
  return { left: box.left, top, width: box.width };
}

const placeOf = (button: HTMLElement) => JSON.parse(button.dataset.place ?? "null") as PartPlace;

/** The block a place is in: its frame in the chart, its row in the pile. */
function blockOf(button: HTMLElement) {
  const frame = button.closest<HTMLElement>("[data-frame]");
  if (frame) return frame;
  const holder = button.closest("li")?.parentElement?.closest("li[data-part]");
  return holder?.querySelector<HTMLElement>("[data-row]") ?? undefined;
}

/**
 * The place the pointer aims at: the nearest. The end of a block and what follows it are one line
 * in the pile, told apart by where they start: the innermost whose indent the pointer is past.
 * `isSame`: the parts are there already. It gives way to another on the same line.
 */
function aimed(root: HTMLElement, x: number, y: number, isSame: (button: HTMLElement) => boolean) {
  let nearest: { button: HTMLElement; line: Target["line"]; away: number; same: boolean }[] = [];
  for (const button of root.querySelectorAll<HTMLElement>("[data-drop]")) {
    const line = lineOf(button);
    const beside = Math.max(line.left - x, x - line.left - line.width, 0);
    const away = Math.hypot(beside, y - line.top);
    const best = nearest[0]?.away ?? REACH;
    if (away > best + 0.5) continue;
    const found = { button, line, away, same: false };
    nearest = away < best - 0.5 ? [found] : [...nearest, found];
  }
  for (const each of nearest) each.same = isSame(each.button);
  return nearest
    .filter((each) => !each.same || nearest.every((other) => other.same))
    .toSorted((one, other) => other.line.left - one.line.left)[0];
}

/** Fades what is dragged where it was, until it is dropped. */
function fade(sources: HTMLElement[]) {
  for (const source of sources) source.style.opacity = "0.35";
  return () => {
    for (const source of sources) source.style.opacity = "";
  };
}

/** Lights the block the parts would go in. */
function light(block: HTMLElement) {
  block.dataset.lit = "";
  return () => {
    delete block.dataset.lit;
  };
}

/** What follows the pointer: the parts, as they are drawn. */
function Ghost({ sources }: { sources: HTMLElement[] }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const holder = box.current;
    if (!holder) return;
    const copies = sources.map((source) => {
      const copy = source.cloneNode(true) as HTMLElement;
      // Its « + » and its marks are those of the part that stays.
      for (const place of copy.querySelectorAll("[data-drop]")) place.remove();
      const size = source.getBoundingClientRect();
      copy.style.width = `${source.offsetWidth}px`;
      // The chart may be zoomed: the copy is out of it.
      copy.style.zoom = String(size.width / source.offsetWidth || 1);
      copy.style.opacity = "";
      return copy;
    });
    holder.replaceChildren(...copies);
  }, [sources]);
  return (
    <div
      ref={box}
      aria-hidden
      inert
      className="flex max-h-60 max-w-[430px] flex-col gap-1 overflow-hidden rounded-[10px] border border-primary bg-card opacity-95 shadow-xl ring-1 ring-primary"
    />
  );
}

export function MovableParts({
  outline,
  moves,
  disabled,
  children,
}: {
  outline: OutlineNode[];
  moves: Moves;
  /** Nothing is written from the views, or a merge is on its way: no part moves. */
  disabled: boolean;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag>();
  // By its id: the file may change before the press is a drag.
  const press = useRef<{ x: number; y: number; at: number; id: string } | undefined>(undefined);
  // The file changed under the drag (an edit on its way landed): given up, or another part would
  // move, the one that is now where this one was.
  if (drag && drag.outline !== outline) setDrag(undefined);
  // What each place would do to the parts dragged: read once, a drag goes over it many times.
  const checked = useRef(new Map<string, ReturnType<Moves["check"]>>());

  const nodeOf = (id: string | undefined) => {
    const node = id ? findChosen(outline, { id, kind: "step", path: [] }, false) : undefined;
    return node && moves.spotOf(node) ? node : undefined;
  };
  const nodeAt = (target: EventTarget | null) =>
    nodeOf(
      target instanceof Element
        ? target.closest<HTMLElement>("[data-node]")?.dataset.node
        : undefined,
    );

  const targetAt = (parts: OutlineNode[], sources: HTMLElement[], x: number, y: number) => {
    const view = root.current;
    // Over what lies on the view (the drawer) or beside it, the drag aims at nothing.
    const under = document
      .elementsFromPoint(x, y)
      .find((element) => !element.closest("[data-dragging]"));
    if (!view || !under || !view.contains(under)) return undefined;
    const check = (button: HTMLElement) => {
      if (sources.some((source) => source.contains(button))) return "same" as const;
      const key = button.dataset.place ?? "";
      const known = checked.current.get(key) ?? moves.check(parts, placeOf(button));
      checked.current.set(key, known);
      return known;
    };
    const found = aimed(view, x, y, (button) => check(button) === "same");
    if (!found || found.same) return undefined;
    const result = check(found.button);
    return {
      place: placeOf(found.button),
      line: found.line,
      button: found.button,
      refused: typeof result === "object" ? result.refused : undefined,
    };
  };

  const onMove = useEffectEvent((event: PointerEvent) => {
    const { clientX: x, clientY: y } = event;
    if (drag) {
      const target = targetAt(drag.parts, drag.sources, x, y);
      // Over what is held now: a move that comes with the release does not start it again.
      setDrag((now) => now && { ...now, x, y, target });
      return;
    }
    const from = press.current;
    if (!from || Math.hypot(x - from.x, y - from.y) < SLACK) return;
    press.current = undefined;
    if (event.timeStamp - from.at < pressToDrag.delay) return;
    const node = nodeOf(from.id);
    if (!node) return;
    const parts = moves.with(node);
    const sources = parts.flatMap((part) => {
      const id = CSS.escape(nodeId(part));
      return [...(root.current?.querySelectorAll<HTMLElement>(`[data-part="${id}"]`) ?? [])].slice(
        0,
        1,
      );
    });
    if (sources.length === 0) return;
    checked.current.clear();
    setDrag({ parts, outline, sources, x, y, target: targetAt(parts, sources, x, y) });
  });
  const onEnd = useEffectEvent((dropped: boolean) => {
    press.current = undefined;
    if (!drag) return;
    setDrag(undefined);
    const { target } = drag;
    if (dropped && target && target.refused === undefined) moves.move(drag.parts, target.place);
  });
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (drag) {
      // The keys wait for its end: Escape gives it up and leaves the drawer open.
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") onEnd(false);
      return;
    }
    // With a menu open, Escape closes the menu, and what it was opened on stays chosen.
    if (event.key !== "Escape" || document.querySelector('[role="menu"]')) return;
    if (moves.parts.length > 0) moves.clear();
  });
  useEffect(() => {
    const move = (event: PointerEvent) => onMove(event);
    const up = (event: PointerEvent) => onEnd(event.button === 0);
    const cancel = () => onEnd(false);
    const key = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", key, true);
    };
  }, []);

  // Near an edge, the view scrolls, the pointer still: what it aims at moves under it.
  const dragging = drag !== undefined;
  const onFrame = useEffectEvent(() => {
    const scroller = root.current?.querySelector<HTMLElement>("[data-scroller]");
    if (!drag || !scroller) return;
    const box = scroller.getBoundingClientRect();
    const step = (at: number, from: number, to: number) =>
      at < from + EDGE ? -SCROLL_STEP : at > to - EDGE ? SCROLL_STEP : 0;
    const { scrollTop, scrollLeft } = scroller;
    scroller.scrollBy(step(drag.x, box.left, box.right), step(drag.y, box.top, box.bottom));
    if (scroller.scrollTop === scrollTop && scroller.scrollLeft === scrollLeft) return;
    const target = targetAt(drag.parts, drag.sources, drag.x, drag.y);
    setDrag((now) => now && { ...now, target });
  });
  useEffect(() => {
    if (!dragging) return;
    let frame = requestAnimationFrame(function tick() {
      onFrame();
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [dragging]);

  // What is dragged is faded where it was, and the block it would go in is lit.
  const sources = drag?.sources;
  useEffect(() => sources && fade(sources), [sources]);
  const aim = drag?.target;
  const lit = aim && aim.refused === undefined ? blockOf(aim.button) : undefined;
  useEffect(() => lit && light(lit), [lit]);

  const onPointerDown = (event: ReactPointerEvent) => {
    press.current = undefined;
    // A finger scrolls the view: its way is the menu of a long press.
    if (disabled || event.button !== 0 || event.shiftKey || event.pointerType === "touch") return;
    const node = nodeAt(event.target);
    if (!node) return;
    press.current = { x: event.clientX, y: event.clientY, at: event.timeStamp, id: nodeId(node) };
  };
  const onClick = (event: MouseEvent) => {
    const node = event.shiftKey && !disabled ? nodeAt(event.target) : undefined;
    if (!node) {
      moves.clear();
      return;
    }
    // Not a choice of one part, which opens its drawer.
    event.preventDefault();
    event.stopPropagation();
    moves.extend(node);
  };

  return (
    <>
      <div
        ref={root}
        className="h-full"
        onPointerDown={onPointerDown}
        // Shift and a click would also select the text between the two.
        onMouseDown={(event) => {
          if (event.shiftKey && nodeAt(event.target)) event.preventDefault();
        }}
        onClickCapture={onClick}
      >
        {children}
      </div>
      {drag &&
        createPortal(
          // Over the page: nothing under the pointer reacts to it, nor takes the click at its end.
          <div className="fixed inset-0 z-50 cursor-grabbing" data-dragging="">
            <div
              className="fixed flex flex-col items-start gap-2.5"
              style={{ left: drag.x - HELD.x, top: drag.y - HELD.y }}
            >
              <Ghost sources={drag.sources} />
              {aim?.refused !== undefined && (
                <p
                  role="alert"
                  className="max-w-72 rounded-md border border-destructive/45 bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-xl"
                >
                  {aim.refused}
                </p>
              )}
            </div>
            {aim && (
              <span
                aria-hidden
                data-landing={aim.refused === undefined ? "moves" : "refused"}
                className={cn(
                  "fixed h-[3px] -translate-y-1/2 rounded-full",
                  aim.refused === undefined ? "bg-primary" : "bg-destructive",
                )}
                style={aim.line}
              />
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
