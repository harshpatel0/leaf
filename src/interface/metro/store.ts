import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';
import type { TileStyle } from '@/data/tilesStore';
import type { SizeChoice, TileSize } from '@/interface/metro/grid';

/** What colours tiles are: all in the accent, or each in its own icon's colour. */
export type TileColours = 'accent' | 'mixed';

interface MetroState {
  /** Tile looks you've set, by member key. Metro's own: Ratio's (in `tilesStore`) are never read or changed here. */
  styles: Record<string, TileStyle>;
  /** Tile sizes you've set, by member key (app, `sc:` shortcut, `folder:`). The rest use `defaultSize`. */
  sizes: Record<string, TileSize>;
  /** Bento: a mix of sizes that leaves no gaps. */
  defaultSize: 'bento' | 'small' | 'medium';
  /** Where pinned apps, shortcuts and folders are: among the tiles, or in a tray you swipe up (as in Ratio). */
  pinnedPlace: 'page' | 'tray';
  /** Drawers are always open (Windows Phone), rather than opening when tapped. */
  drawersOpen: boolean;
  /** Small tiles across the page. */
  columns: 4 | 6;
  tileColours: TileColours;
  /** 0.4-1: how solid coloured tiles are over the wallpaper. */
  tileOpacity: number;
  /** Tiles turn over to show what's new. */
  liveTiles: boolean;
  /** Off: tiles count notifications but never show what they say. */
  showContent: boolean;
  /** The wallpaper drifts and pages slide at their own speed. */
  parallax: boolean;

  set: (patch: Partial<Omit<MetroState, 'styles' | 'sizes' | 'set' | 'setStyle' | 'setSize' | 'resetSizes'>>) => void;
  setStyle: (key: string, style: TileStyle) => void;
  /** Null: back to the usual size. */
  setSize: (key: string, size: TileSize | null) => void;
  resetSizes: () => void;
}

export const useMetroStore = create<MetroState>()(
  persist(
    (set) => ({
      styles: {},
      sizes: {},
      defaultSize: 'bento',
      pinnedPlace: 'page',
      drawersOpen: false,
      columns: 4,
      tileColours: 'accent',
      tileOpacity: 0.85,
      liveTiles: true,
      showContent: true,
      parallax: true,

      set: (patch) => set(patch),
      setStyle: (key, style) =>
        set((state) => {
          const styles = { ...state.styles };
          if (style === 'classic') delete styles[key];
          else styles[key] = style;
          return { styles };
        }),
      setSize: (key, size) =>
        set((state) => {
          const sizes = { ...state.sizes };
          if (size) sizes[key] = size;
          else delete sizes[key];
          return { sizes };
        }),
      resetSizes: () => set({ sizes: {} }),
    }),
    {
      name: 'canopy.metro',
      storage: createJSONStorage(() => mmkvStorage),
      version: 1,
      // 1: bigger tiles - everyone starts on Bento, four across.
      migrate: (saved) => ({ ...(saved as MetroState), defaultSize: 'bento' as const, columns: 4 as const }),
    },
  ),
);

/** A tile's look in Metro. */
export function useTileStyle(key: string): TileStyle {
  return useMetroStore((state) => state.styles[key] ?? 'classic');
}

/** The size you've set for a tile, if you have. */
export function useOwnTileSize(key: string): TileSize | null {
  return useMetroStore((state) => state.sizes[key] ?? null);
}

/** Tile sizes for laying out a grid: what you set, else Bento's pick or the usual size. */
export function useTileSizes(): (key: string) => SizeChoice {
  const sizes = useMetroStore((state) => state.sizes);
  const usual = useMetroStore((state) => state.defaultSize);
  return (key) => sizes[key] ?? (usual === 'bento' ? 'auto' : usual);
}
