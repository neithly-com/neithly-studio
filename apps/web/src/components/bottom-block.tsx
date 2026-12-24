import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useDrawerWidth } from "#src/components/ui/drawer-edge";
import { Tooltip } from "#src/components/ui/tooltip";
import { cn } from "#src/lib/utils";

const HEIGHT_DEFAULT = 192;
const HEIGHT_MIN = 64;
/** How far an arrow key moves the edge. */
const HEIGHT_STEP = 16;

/**
 * The block under the explorer of the editor, shared by « Éléments » and « Installés »: a heading
 * that folds it, and a body whose height is the one the viewer gives it by dragging its top edge,
 * kept in this browser. It is one height for both, since only one of them shows at a time.
 */
export function BottomBlock({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation(["editor", "common"]);
  const size = useDrawerWidth("elements-height");
  const height = size.width ?? HEIGHT_DEFAULT;
  const body = useRef<HTMLDivElement>(null);
  const start = useRef<{ y: number; height: number; moved: boolean }>(undefined);
  const [active, setActive] = useState(false);
  // At most 60% of the screen, as before: the files keep room.
  const clamp = (value: number) =>
    Math.min(Math.max(value, HEIGHT_MIN), Math.round(window.innerHeight * 0.6));
  // Dragging up grows it: its edge is on top.
  const at = (clientY: number) => start.current!.height + (start.current!.y - clientY);
  return (
    <details open className="group/elements relative border-t">
      <Tooltip content={t("common:drawer.resizeHeight")}>
        <span
          role="separator"
          aria-orientation="horizontal"
          aria-label={t("workspace.elementsHeight")}
          aria-valuenow={Math.round(height)}
          aria-valuemin={HEIGHT_MIN}
          tabIndex={0}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            start.current = {
              y: event.clientY,
              height: body.current?.getBoundingClientRect().height ?? height,
              moved: false,
            };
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
            const by =
              event.key === "ArrowUp"
                ? HEIGHT_STEP
                : event.key === "ArrowDown"
                  ? -HEIGHT_STEP
                  : undefined;
            if (by === undefined) return;
            event.preventDefault();
            size.save(clamp(height + by));
          }}
          className={cn(
            "absolute inset-x-0 top-0 z-30 h-3 -translate-y-1/2 cursor-row-resize touch-none outline-none pointer-coarse:pointer-events-none",
            "after:absolute after:inset-x-0 after:top-1/2 after:h-0.5 after:-translate-y-1/2 after:bg-primary/60 after:opacity-0 after:transition-opacity after:duration-fast",
            "hover:after:opacity-100 focus-visible:bg-primary/15 focus-visible:after:bg-primary focus-visible:after:opacity-100",
            active && "after:bg-primary after:opacity-100",
          )}
        />
      </Tooltip>
      <summary className="cursor-pointer list-none px-3 py-1.5 text-xs font-medium text-muted-foreground uppercase outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        {title}
      </summary>
      <div ref={body} style={{ height }} className="max-h-[60vh] min-h-16 overflow-auto px-1 pb-2">
        {children}
      </div>
    </details>
  );
}
