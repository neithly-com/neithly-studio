import { type DragEvent, type PointerEvent, useRef } from "react";

// A drag starts only after a short press (#474): a click, even one that slips a little, never
// moves a file or an application. The browser starts a native drag as soon as the pointer moves
// with its button down; the drag is cancelled at its start when the press was shorter.

/**
 * How long a press lasts before it may drag, in milliseconds. Tests that drag with Playwright,
 * which presses and moves at once, set it to 0; the tests of the delay set it back.
 */
export const pressToDrag = { delay: 200 };

/** What a draggable item listens to: when its press began, and whether a drag may start. */
export function usePressToDrag() {
  const pressedAt = useRef<number | undefined>(undefined);
  return {
    onPointerDown: (event: PointerEvent) => {
      pressedAt.current = event.timeStamp;
    },
    /** Cancels a drag that starts too soon after its press; says whether it goes on. */
    allows: (event: DragEvent) => {
      const at = pressedAt.current;
      if (at !== undefined && event.timeStamp - at >= pressToDrag.delay) return true;
      // No press seen (a drag started by the keyboard or a script): only without a delay.
      if (at === undefined && pressToDrag.delay === 0) return true;
      event.preventDefault();
      return false;
    },
  };
}
