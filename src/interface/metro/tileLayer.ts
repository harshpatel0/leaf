import { createContext } from 'react';

/** How tiles here rank as places to drop things: the highest under the finger wins. Null: not a place to drop (out of sight). */
export interface Layer {
  tile: number;
  /** What's behind the tiles: an open folder. */
  group: number;
}

const PAGE: Layer = { tile: 1, group: 0 };
/** The pinned tray lies over the page, so all of it beats the page's tiles - but not the drag zones (2). */
export const TRAY_LAYER: Layer = { tile: 1.9, group: 1.5 };
export const TRAY_BACK_PRIORITY = 1.2;

export const TileLayer = createContext<Layer | null>(PAGE);
