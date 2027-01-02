import { ChevronRight } from "lucide-react";
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

import { useFrameRoom } from "#src/components/table/frame-room";
import { TableFrameContext } from "#src/components/table/table-context";
import { Button } from "#src/components/ui/button";
import { Tooltip } from "#src/components/ui/tooltip";
import { cn } from "#src/lib/utils";

/**
 * The frame of every table: a border, a sideways scroll inside it and never in the page, the first
 * column kept in view, and an edge that says there are columns left at the right (a fade and an arrow).
 * It also holds the words only a screen reader reads, which, absolute and alone, widened the page.
 *
 * - `room="window"`: the frame takes the height the window leaves and scrolls up and down inside
 *   itself, so the column titles stay in view (a big table). With `view` (`useTableWindow`), the
 *   frame and its height come from it, as the virtualizer scrolls this very frame.
 * - `room="content"`: the frame grows with its rows and the page scrolls.
 *
 * The ground the frozen cells, the titles and the fade paint is `--table-bg`, the ground of the page
 * when nothing sets it: a table in a card, which is not that ground, is in an element that sets
 * `--table-bg: var(--card)` (`[--table-bg:var(--card)]`), or the frozen column would be a darker
 * band over the card. The frame itself has no ground: it shows its parent's.
 *
 * `firstWidth` is the width of the frozen first column (a CSS length), at most 7.5 rem on a phone.
 * `minWidth` makes the columns share a fixed layout of at least that width; without it the
 * columns take what their content and their minimum widths ask. `border-separate` and no
 * `border-collapse`: a sticky cell loses its borders in a collapsed table.
 */
export function TableFrame({
  label,
  regionLabel,
  room,
  view,
  busy = false,
  firstWidth,
  minWidth,
  size,
  nextLabel,
  children,
}: {
  /** What the table is, for a screen reader and for the keyboard stop of the frame. */
  label: string;
  /**
   * What the keyboard stop of the frame is called, when the table keeps its own name (a table a
   * reader looks up by its name, as the rows of a table of the database). Alone, `label` names
   * the stop and the table loses it: a name said once.
   */
  regionLabel?: string;
  room: "content" | "window";
  view?: { frame: RefObject<HTMLDivElement | null>; style: { maxHeight: number } | undefined };
  /** A refetch is under way: the rows are dimmed and the table says it is busy. */
  busy?: boolean;
  firstWidth: string;
  minWidth?: string;
  /** The whole size of a table drawn by window, so a reader hears it and not only what is drawn. */
  size?: { rows: number; columns: number };
  /** What the arrow is called, when the columns have a name of their own (« next environment »). */
  nextLabel?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation("common");
  const arrowLabel = nextLabel ?? t("table.next");
  const own = useFrameRoom(view === undefined && room === "window");
  const frame = view?.frame ?? own.frame;
  const style = view?.style ?? own.style;
  const tall = room === "window";
  const [more, setMore] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  // The width of the vertical scrollbar, which the fade must not cover.
  const [gutter, setGutter] = useState(0);
  const arrow = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = frame.current;
    if (!element) return undefined;
    const measure = () => {
      // A pixel of slack: a zoomed page leaves fractions of one at the end of the scroll.
      const hidden = element.scrollWidth - element.clientWidth - element.scrollLeft > 1;
      // The arrow goes away at the end: its focus stays on what it scrolled.
      if (!hidden && arrow.current === document.activeElement) element.focus();
      setMore(hidden);
      setOverflowing(
        element.scrollWidth - element.clientWidth > 1 ||
          element.scrollHeight - element.clientHeight > 1,
      );
      setGutter(Math.max(0, element.offsetWidth - element.clientWidth - 2));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    // The table too: a column added widens it, not its frame.
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    element.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", measure);
    };
  }, [frame]);
  const next = () => {
    const element = frame.current;
    if (!element) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollBy({ left: element.clientWidth / 2, behavior: reduced ? "instant" : "smooth" });
  };
  const tableStyle: CSSProperties & Record<`--${string}`, string | undefined> = {
    "--first-wide": firstWidth,
    minWidth,
  };
  return (
    <TableFrameContext value={{ tall }}>
      {/* Isolated: the frozen cells have a z-index of their own, which must not climb over the
          menus of the page, and the fade must stay over them. */}
      <div className="relative isolate min-w-0">
        <div
          ref={frame}
          style={style}
          // Reachable by keyboard when there is something to scroll: the arrows then scroll it.
          role={overflowing ? "region" : undefined}
          aria-label={overflowing ? (regionLabel ?? label) : undefined}
          tabIndex={overflowing ? 0 : undefined}
          className={cn(
            "overscroll-x-contain rounded-md border outline-none focus-visible:ring-2 focus-visible:ring-ring",
            tall ? "overflow-auto" : "overflow-x-auto",
          )}
        >
          <table
            // Named once: by the region when there is one, else by the table itself.
            aria-label={overflowing && regionLabel === undefined ? undefined : label}
            aria-busy={busy || undefined}
            aria-rowcount={size ? size.rows + 1 : undefined}
            aria-colcount={size?.columns}
            style={tableStyle}
            className={cn(
              "border-separate border-spacing-0 text-sm [--first:var(--first-wide)] max-sm:[--first:7.5rem]",
              minWidth === undefined ? "w-full" : "w-full table-fixed",
              "[&_tbody_tr:last-child>*]:border-b-0",
              busy && "[&_tbody]:opacity-60",
            )}
          >
            {children}
          </table>
        </div>
        {more && (
          <>
            {/* 80 px of fade, and 32 on a phone, where it would cover half of a short column. */}
            <div
              aria-hidden
              style={{ right: gutter + 1 }}
              className="pointer-events-none absolute inset-y-px z-40 w-8 rounded-r-md bg-linear-to-l from-(--table-bg,var(--background)) to-transparent sm:w-20"
            />
            <Tooltip content={arrowLabel}>
              <Button
                ref={arrow}
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label={arrowLabel}
                onClick={next}
                style={{ right: gutter + 8 }}
                className="absolute top-1/2 z-50 -translate-y-1/2 rounded-full bg-card dark:bg-card"
              >
                <ChevronRight aria-hidden />
              </Button>
            </Tooltip>
          </>
        )}
      </div>
    </TableFrameContext>
  );
}
