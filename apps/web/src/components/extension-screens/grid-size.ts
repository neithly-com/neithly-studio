/** A grid of at least this many cells (rows times columns) is drawn by window. */
export const VIRTUAL_FROM = 400;
export const ROW_HEIGHT = 64;
/** A role column is as wide as in the unwindowed grid: its name wraps over lines. */
export const COLUMN_WIDTH = 136;
export const USED_BY_WIDTH = 240;
export const FIRST_COLUMN = 176;
/** The title of a row of a document is a name typed by hand: it needs room to be edited. */
export const TITLE_WIDTH = 256;
/** A field beside the title of a row, and the pencil and trash of the row. */
export const LEADING_WIDTH = 176;
export const ACTIONS_WIDTH = 96;

/** The width of a windowed table: the title, the fields beside it, the columns, and what ends the row. */
export const tableWidth = (parts: {
  first: number;
  leading: number;
  columns: number;
  usedBy: boolean;
  actions: boolean;
}) =>
  parts.first +
  parts.leading * LEADING_WIDTH +
  parts.columns +
  (parts.usedBy ? USED_BY_WIDTH : 0) +
  (parts.actions ? ACTIONS_WIDTH : 0);
