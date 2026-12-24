import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import { type ReactElement, type ReactNode, useState } from "react";

import { NOTCH_CLASS, SURFACE } from "#src/components/ui/menu";
import { cn } from "#src/lib/utils";

/**
 * A short sentence that shows after a moment over `children` (a single element, which keeps its own
 * name: a tooltip names nothing, so an icon still carries an `aria-label`), or at its focus from the
 * keyboard. It replaces the native `title`, which cannot be styled, comes late and never shows on a
 * touch screen. `children` gets the trigger's props: it must pass them on to a DOM element.
 */
export function Tooltip({
  content,
  children,
}: {
  /** Nothing to say (a text that is not there yet, a hint that does not apply): the child with no tooltip. */
  content: ReactNode | undefined;
  children: ReactElement<Record<string, unknown>>;
}) {
  const [open, setOpen] = useState(false);
  // Kept in the tree, off: a child whose hint comes and goes is never remounted (it would lose its
  // focus).
  const silent = content === undefined || content === null || content === "" || content === false;
  return (
    <TooltipPrimitive.Root
      disabled={silent}
      open={open}
      onOpenChange={(next, details) => {
        // Escape closes the tooltip and goes on, untouched, to what is open under it (a menu, a
        // drawer, a pane): Base UI would stop it and mark it handled, and a tip must never take the
        // key from the one thing the viewer means to close. Cancelled, it closes by our hand.
        if (details.reason === "escape-key") {
          details.cancel();
          details.allowPropagation();
          setOpen(false);
          return;
        }
        setOpen(next);
      }}
    >
      <TooltipPrimitive.Trigger render={children} />
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Positioner
          sideOffset={8}
          collisionPadding={8}
          className="pointer-events-none z-50"
        >
          <TooltipPrimitive.Popup
            className={cn(SURFACE, "pointer-events-none max-w-xs px-2 py-1 text-xs shadow-md")}
          >
            {content}
            <TooltipPrimitive.Arrow className={NOTCH_CLASS} />
          </TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
