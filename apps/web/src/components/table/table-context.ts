import { createContext } from "react";

/**
 * What a table frame tells its cells: `tall` when the frame scrolls up and down inside itself, the
 * only case where the column titles can stay in view (D4 of the common table sheet). In a frame that
 * grows with its rows the page scrolls, and a sticky title would have nothing to stick to.
 */
export const TableFrameContext = createContext({ tall: false });
