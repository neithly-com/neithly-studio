import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useDrawerWidth } from "#src/components/ui/drawer-edge";
import { Tooltip } from "#src/components/ui/tooltip";
import { cn } from "#src/lib/utils";

/** How far an arrow key moves the edge, and the smallest and tallest the dock gets. */
const STEP = 16;
const MIN = 120;
const MAX = 720;

/**
 * The top edge of the dock of the test mode: dragged, it sizes the dock, whose height this browser
 * keeps; focused, the arrows do; a double click gives it its own height back. Inert under a
 * finger, as the edges of the columns are: the keyboard still sizes it.
 */
export function DockEdge({
  label,
  size,
}: {
  label: string;
  size: ReturnType<typeof useDrawerWidth>;
}) {
  const { t } = useTranslation("common");
  const start = useRef<{ y: number; height: number; moved: boolean }>(undefined);
  const edge = useRef<HTMLSpanElement>(null);
  const [active, setActive] = useState(false);
  const drawn = () => Math.round(edge.current?.parentElement?.getBoundingClientRect().height ?? 0);
  const clamp = (height: number) => Math.min(Math.max(height, MIN), MAX);
  // Up from the dock makes it taller.
  const at = (clientY: number) => start.current!.height + (start.current!.y - clientY);
  return (
    <Tooltip content={t("drawer.resizeHeight")}>
      <span
        ref={edge}
        role="separator"
        aria-orientation="horizontal"
        aria-label={label}
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-valuenow={size.width ?? Math.min(Math.max(224, MIN), MAX)}
        tabIndex={0}
        onPointerDown={(event) => {
          if (event.button !== 0 || event.pointerType === "touch") return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          start.current = { y: event.clientY, height: drawn(), moved: false };
          setActive(true);
        }}
        onPointerMove={(event) => {
          if (!start.current) return;
          start.current.moved = true;
          size.drag(clamp(at(event.clientY)));
        }}
        onPointerUp={(event) => {
          if (!start.current) return;
          if (start.current.moved) size.save(clamp(at(event.clientY)));
          start.current = undefined;
          setActive(false);
        }}
        onPointerCancel={() => {
          start.current = undefined;
          setActive(false);
          size.drag(undefined);
        }}
        onDoubleClick={() => size.save(undefined)}
        onKeyDown={(event) => {
          const by = event.key === "ArrowUp" ? STEP : event.key === "ArrowDown" ? -STEP : undefined;
          if (by === undefined) return;
          event.preventDefault();
          size.save(clamp((size.width ?? drawn()) + by));
        }}
        className={cn(
          "hit-area absolute inset-x-0 -top-1.5 z-10 flex h-3 cursor-row-resize touch-none items-center justify-center outline-none",
          "after:h-0.5 after:w-full after:bg-transparent after:transition-colors hover:after:bg-primary/50 focus-visible:after:bg-primary",
          active && "after:bg-primary",
        )}
      />
    </Tooltip>
  );
}
