import type { ReactNode } from "react";

import { DrawerEdge, useDrawerWidth } from "#src/components/ui/drawer-edge";
import { cn } from "#src/lib/utils";

/**
 * Two panes side by side, a source and its preview: the bar between them is dragged to the left
 * or the right, or moved with the arrows, a double click gives the halves back, and the width the
 * viewer chose is kept in this browser under `id` (R28). Under each other in a narrow space, where
 * there is no bar. The `start` pane is drawn as it comes, always first in the tree: what holds
 * state (an editor) keeps it when the `end` pane comes and goes.
 */
export function SplitPane({
  id,
  label,
  start,
  end,
  className,
}: {
  /** What keeps the width: one per place the split is in. */
  id: string;
  /** What the bar sizes: « Largeur de l'aperçu ». */
  label: string;
  /** The first pane: it takes what the other leaves. */
  start: ReactNode;
  /** The second pane, which the bar sizes; none, the first has the whole space. */
  end?: ReactNode;
  className?: string;
}) {
  const size = useDrawerWidth(`split:${id}`);
  return (
    // The container is outside the row: a container query cannot restyle the container itself.
    <div className={cn("@container/split flex min-h-0 flex-1 flex-col", className)}>
      <div className="flex min-h-0 flex-1 flex-col @2xl/split:flex-row">
        {start}
        {end !== undefined && end !== null && end !== false && (
          <div
            style={
              size.width === undefined
                ? undefined
                : ({ "--split-end": `${size.width}px` } as React.CSSProperties)
            }
            className={cn(
              "relative flex min-h-0 min-w-0 flex-1 flex-col border-t @2xl/split:border-t-0 @2xl/split:border-l",
              // Never so wide that the first pane is left with less than a drawer's minimum.
              size.width !== undefined &&
                "@2xl/split:w-(--split-end) @2xl/split:max-w-[calc(100%-18rem)] @2xl/split:flex-none",
            )}
          >
            {end}
            {/* After the pane it sizes: Tab goes into the preview first, then to its bar. */}
            <DrawerEdge label={label} size={size} side="left" className="hidden @2xl/split:block" />
          </div>
        )}
      </div>
    </div>
  );
}
