import { type ReactNode, type RefObject, useLayoutEffect, useState } from "react";

import { Cell } from "#src/components/table/cells";

/**
 * The one row of a table that has no rows: its headers stay and a sentence stands under them, in
 * the frame. The sentence is as wide as the frame and kept at its left edge (`sticky`), so it stays
 * in view when the columns scroll sideways (a phone), instead of being centred in a table that is
 * wider than the frame. `frame` is the one given to `TableFrame`.
 */
export function EmptyRow({
  columns,
  frame,
  children,
}: {
  /** How many columns the row spans: all of them. */
  columns: number;
  frame: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const [width, setWidth] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return undefined;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [frame]);
  return (
    <tr>
      <Cell colSpan={columns} className="border-b-0 p-0 text-center">
        <div style={{ width }} className="sticky left-0 px-4 py-5.5 text-sm text-muted-foreground">
          {children}
        </div>
      </Cell>
    </tr>
  );
}
