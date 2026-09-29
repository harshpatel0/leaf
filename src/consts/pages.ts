/** Left → right: Root (widget feed), Tiles (home), Drawer (every app, A–Z). */
export enum PageId {
  Root = 0,
  Tiles = 1,
  Drawer = 2,
}

export const PAGE_ORDER = [PageId.Root, PageId.Tiles, PageId.Drawer] as const;

export const DEFAULT_PAGE = PageId.Tiles;
