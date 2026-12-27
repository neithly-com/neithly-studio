import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";

import { cn } from "#src/lib/utils";

/** Whether the scrolling part of the sidebar holds more than it shows. */
const OverflowContext = createContext(false);

/** True while the menu of the sidebar scrolls: a count of the applications is worth showing. */
export function useSidebarOverflow() {
  return useContext(OverflowContext);
}

/**
 * The scrolling part of the sidebar, alone to scroll: the search and the settings stay in sight.
 * It measures itself, on its size, its content and its scroll: it tells its content when it
 * overflows (`useSidebarOverflow`), and fades its bottom edge while more is below, never at the
 * end of the list. The padding at the bottom of the scroll keeps a row reached by the keyboard
 * out from under the fade.
 */
export function SidebarScroll({ rail, children }: { rail: boolean; children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const [below, setBelow] = useState(false);

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const measure = () => {
      const over = element.scrollHeight > element.clientHeight;
      setOverflowing(over);
      // A pixel of slack: scrollTop is fractional on a scaled screen.
      setBelow(over && element.scrollTop + element.clientHeight < element.scrollHeight - 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (content.current) observer.observe(content.current);
    element.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", measure);
    };
  }, []);

  return (
    <OverflowContext.Provider value={overflowing}>
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scroller}
          data-scroll=""
          className={cn(
            "min-h-0 flex-1 scroll-pb-7 overflow-y-auto overscroll-contain p-2",
            // The rail keeps no gutter for a scroll bar: a gutter on its right put its icons a few
            // pixels left of those above and below it (Windows draws one). It still scrolls, by the
            // wheel or a swipe, with no bar.
            rail
              ? "[scrollbar-width:none] [scrollbar-gutter:auto]"
              : "[scrollbar-width:thin] [scrollbar-gutter:stable]",
          )}
        >
          <div ref={content}>{children}</div>
        </div>
        {below && (
          <div
            aria-hidden
            data-testid="sidebar-fade"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-2 h-7 bg-linear-to-t from-sidebar to-transparent"
          />
        )}
      </div>
    </OverflowContext.Provider>
  );
}
