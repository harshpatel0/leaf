/** Laying tiles out on the start grid. Plain maths, no React. */

export type TileSize = 'small' | 'wide' | 'medium' | 'large';

/** Width × height of each size, in small tiles. */
export const TILE_SPAN: Record<TileSize, { w: number; h: number }> = {
  small: { w: 1, h: 1 },
  wide: { w: 2, h: 1 },
  medium: { w: 2, h: 2 },
  large: { w: 4, h: 2 },
};

/** A tile that hasn't been given a size: Bento picks one. */
export type SizeChoice = TileSize | 'auto';

export interface Placed {
  col: number;
  row: number;
  /** Its size in small tiles. */
  w: number;
  h: number;
}

/** Bento's sizes for tiles left on auto, over and over: big and small in turn. Each half fills two rows of four. */
const BENTO: TileSize[] = ['medium', 'wide', 'small', 'small', 'small', 'small', 'medium', 'wide'];

/** Sizes for a grid, with Bento's in place of the autos. */
export function resolveSizes(sizes: SizeChoice[]): TileSize[] {
  let next = 0;
  return sizes.map((size) => (size === 'auto' ? BENTO[next++ % BENTO.length] : size));
}

/** The size a tile is drawn as, going by the room it ended up with. */
export function sizeOfSpan(w: number, h: number): TileSize {
  if (h === 1) return w === 1 ? 'small' : 'wide';
  return w >= 4 ? 'large' : 'medium';
}

/**
 * Puts each tile in the first space it fits, reading left to right and down, so small tiles fill the
 * gaps bigger ones leave. With `fill`, tiles then grow into any gaps still left. Returns each tile's
 * cell and how many rows it all takes.
 */
export function packTiles(sizes: TileSize[], columns: number, fill = false): { cells: Placed[]; rows: number } {
  const taken: boolean[][] = [];
  const free = (row: number, col: number, w: number, h: number) => {
    for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) if (taken[r]?.[c]) return false;
    return true;
  };
  let rows = 0;
  /** No space above this row: where the search starts. */
  let firstOpen = 0;
  const cells = sizes.map((size): Placed => {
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
        return { col, row, w: span, h };
      }
    }
  });
  if (fill) fillGaps(cells, rows, columns);
  return { cells, rows };
}

/** Grows tiles into the empty cells beside them - sideways if they can, else up or down - so the grid ends flush. */
function fillGaps(cells: Placed[], rows: number, columns: number): void {
  const owner: (Placed | undefined)[][] = Array.from({ length: rows }, () => Array<Placed | undefined>(columns).fill(undefined));
  const claim = (tile: Placed) => {
    for (let r = tile.row; r < tile.row + tile.h; r++) owner[r].fill(tile, tile.col, tile.col + tile.w);
  };
  cells.forEach(claim);
  const emptyColumn = (tile: Placed, col: number) => owner.slice(tile.row, tile.row + tile.h).every((line) => !line[col]);
  const emptyRow = (tile: Placed, row: number) => owner[row].slice(tile.col, tile.col + tile.w).every((cell) => !cell);
  /** Has a neighbour take the empty cell; false if none of them can without overlapping. */
  const grow = (row: number, col: number): boolean => {
    const left = owner[row][col - 1];
    const right = owner[row][col + 1];
    const above = owner[row - 1]?.[col];
    const below = owner[row + 1]?.[col];
    let tile: Placed | undefined;
    if (left && emptyColumn(left, col)) (tile = left).w++;
    else if (right && emptyColumn(right, col)) {
      (tile = right).w++;
      right.col--;
    } else if (above && emptyRow(above, row)) (tile = above).h++;
    else if (below && emptyRow(below, row)) {
      (tile = below).h++;
      below.row--;
    }
    if (tile) claim(tile);
    return !!tile;
  };
  // Each growth can open the way for another, so go again until nothing moves.
  for (let grew = true; grew; ) {
    grew = false;
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) if (!owner[r][c] && grow(r, c)) grew = true;
  }
}

/** Narrower than this and a tile holds only an icon and a count (the smallest, six to a row). */
export const ROOM_FOR_TEXT = 72;

/** Room between the status bar and the top of a page. */
export const PAGE_TOP = 8;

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
