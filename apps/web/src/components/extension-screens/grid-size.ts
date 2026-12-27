/** A grid of at least this many cells (rows times columns) is drawn by window. */
export const VIRTUAL_FROM = 400;
export const ROW_HEIGHT = 64;
export const COLUMN_WIDTH = 240;
export const FIRST_COLUMN = 176;
/** A field beside the title of a row, and the pencil and trash of the row. */
export const LEADING_WIDTH = 176;
export const ACTIONS_WIDTH = 96;

/** The width of a windowed table: the title, the fields beside it, the columns, and what ends the row. */
export const tableWidth = (parts: {
  leading: number;
  columns: number;
  usedBy: boolean;
  actions: boolean;
}) =>
  FIRST_COLUMN +
  parts.leading * LEADING_WIDTH +
  parts.columns +
  (parts.usedBy ? COLUMN_WIDTH : 0) +
  (parts.actions ? ACTIONS_WIDTH : 0);
