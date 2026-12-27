import { useLayoutEffect, useRef, useState } from "react";

/**
 * A grid that scrolls inside its frame takes the height the window leaves under its top, and room
 * for what follows it (its legends), so that the page does not scroll (a heat map, a big grid).
 * Nothing is measured while `framed` is false or its tab is hidden.
 */
export function useFrameRoom(framed: boolean) {
  const frame = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const element = frame.current;
    if (!framed || !element) return undefined;
    const fit = () => {
      // Nothing to measure while its tab is hidden.
      if (element.offsetParent === null) return;
      const top = element.getBoundingClientRect().top + window.scrollY;
      // Everything under the frame (its legends), their gaps and the bottom margin of the page.
      let below = 40;
      for (let next = element.nextElementSibling; next; next = next.nextElementSibling) {
        // The fade and the arrow of the frame float over it: they take no room, and counting
        // the fade (as tall as the frame) left the floor of 160 px while columns were hidden.
        if (!(next instanceof HTMLElement) || getComputedStyle(next).position === "absolute")
          continue;
        below += next.offsetHeight + 8;
      }
      setRoom(Math.max(160, window.innerHeight - top - below));
    };
    fit();
    // Its own size changes when its tab shows (and when the window or the text above it moves it).
    const watch = new ResizeObserver(fit);
    watch.observe(element);
    window.addEventListener("resize", fit);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [framed]);
  return { frame, style: framed && room !== undefined ? { maxHeight: room } : undefined };
}
