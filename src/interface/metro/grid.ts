/** Laying tiles out on the start grid. Plain maths, no React. */

export type TileSize = 'small' | 'wide' | 'medium' | 'large';

/** Width × height of each size, in small tiles. */
export const TILE_SPAN: Record<TileSize, { w: number; h: number }> = {
  small: { w: 1, h: 1 },
  wide: { w: 2, h: 1 },
  medium: { w: 2, h: 2 },
  large: { w: 4, h: 2 },
};

export interface Placed {
  col: number;
  row: number;
}

/**
 * Puts each tile in the first space it fits, reading left to right and down, so small tiles fill the
 * gaps bigger ones leave. Returns each tile's cell and how many rows it all takes.
 */
export function packTiles(sizes: TileSize[], columns: number): { cells: Placed[]; rows: number } {
  const taken: boolean[][] = [];
  const free = (row: number, col: number, w: number, h: number) => {
    for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) if (taken[r]?.[c]) return false;
    return true;
  };
  let rows = 0;
  /** No space above this row: where the search starts. */
  let firstOpen = 0;
  const cells = sizes.map((size) => {
    const { w, h } = TILE_SPAN[size];
    const span = Math.min(w, columns);
    for (let row = firstOpen; ; row++) {
      for (let col = 0; col + span <= columns; col++) {
        if (!free(row, col, span, h)) continue;
        for (let r = row; r < row + h; r++) {
          taken[r] ??= Array<boolean>(columns).fill(false);
          taken[r].fill(true, col, col + span);
        }
        rows = Math.max(rows, row + h);
        while (taken[firstOpen]?.every(Boolean)) firstOpen++;
        return { col, row };
      }
    }
  });
  return { cells, rows };
}

/** Narrower than this and a tile holds only an icon and a count (the smallest, six to a row). */
export const ROOM_FOR_TEXT = 72;

/** The gap between tiles. */
export const TILE_GAP = 8;

/** A small tile's side for a grid this wide. */
export function unitFor(width: number, columns: number): number {
  return (width - TILE_GAP * (columns - 1)) / columns;
}

/** A length of `span` small tiles, the gaps between them included. */
export function spanLength(span: number, unit: number): number {
  return span * unit + (span - 1) * TILE_GAP;
}
