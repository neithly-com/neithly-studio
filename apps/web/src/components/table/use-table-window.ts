import { useVirtualizer } from "@tanstack/react-virtual";

import { useFrameRoom } from "#src/components/table/frame-room";

/**
 * A table of at least this many cells (rows times columns) is drawn by window. Each cell of the grid
 * of rights is a menu, a tooltip and a few readers of its documents: thousands of them took minutes
 * to show (#2073). A search of the browser does not find a row that is not drawn.
 */
export const WINDOW_FROM = 400;
/** A row of one line, measured at 40 px; the window measures the taller ones as they come in view. */
export const ROW_HEIGHT = 40;

export const isWindowed = (rows: number, columns: number) => rows * columns >= WINDOW_FROM;

/**
 * The rows and columns of a big table that are in view, with a few around them, and the space the
 * others would take so that the bars stay true. Give `frame` and `style` to the `TableFrame` (it
 * scrolls inside itself and takes the height the window leaves). A small table is whole: every
 * index, no space.
 */
export function useTableWindow({
  rows,
  columns,
  columnWidth,
  rowHeight = ROW_HEIGHT,
}: {
  rows: number;
  columns: number;
  /** What a column takes, as it is not measured. */
  columnWidth: number;
  rowHeight?: number;
}) {
  const windowed = isWindowed(rows, columns);
  const { frame, style } = useFrameRoom(windowed);
  // oxlint-disable-next-line react/incompatible-library -- TanStack Virtual hands out functions by design; the table re-renders with the list it measures.
  const rowsInView = useVirtualizer({
    count: windowed ? rows : 0,
    getScrollElement: () => frame.current,
    estimateSize: () => rowHeight,
    overscan: 6,
  });
  // oxlint-disable-next-line react/incompatible-library -- as above.
  const columnsInView = useVirtualizer({
    horizontal: true,
    count: windowed ? columns : 0,
    getScrollElement: () => frame.current,
    estimateSize: () => columnWidth,
    overscan: 2,
  });
  const rowItems = rowsInView.getVirtualItems();
  const columnItems = columnsInView.getVirtualItems();
  const all = (count: number) => Array.from({ length: count }, (_, at) => at);
  return {
    windowed,
    frame,
    style,
    rows: {
      indexes: windowed ? rowItems.map((item) => item.index) : all(rows),
      above: windowed ? (rowItems[0]?.start ?? 0) : 0,
      below: windowed ? rowsInView.getTotalSize() - (rowItems.at(-1)?.end ?? 0) : 0,
      measure: windowed ? rowsInView.measureElement : undefined,
    },
    columns: {
      indexes: windowed ? columnItems.map((item) => item.index) : all(columns),
      before: windowed ? (columnItems[0]?.start ?? 0) : 0,
      after: windowed ? columnsInView.getTotalSize() - (columnItems.at(-1)?.end ?? 0) : 0,
      total: windowed ? columnsInView.getTotalSize() : 0,
    },
  };
}

export type TableWindow = ReturnType<typeof useTableWindow>;
