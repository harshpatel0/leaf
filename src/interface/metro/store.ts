import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';
import { DEFAULT_TILE_SETTINGS, useTilesStore } from '@/data/tilesStore';
import type { TileSize } from '@/interface/metro/grid';

/** What colours tiles are: all in the accent, or each app in one of its own (Windows 8). */
export type TileColours = 'accent' | 'mixed';

interface MetroState {
  /** Tile sizes you've set, by member key (app, `sc:` shortcut, `folder:`). The rest use `defaultSize`. */
  sizes: Record<string, TileSize>;
  defaultSize: 'small' | 'medium';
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

  set: (patch: Partial<Omit<MetroState, 'sizes' | 'set' | 'setSize'>>) => void;
  setSize: (key: string, size: TileSize) => void;
}

export const useMetroStore = create<MetroState>()(
  persist(
    (set) => ({
      sizes: {},
      defaultSize: 'small',
      columns: 4,
      tileColours: 'accent',
      tileOpacity: 0.85,
      liveTiles: true,
      showContent: true,
      parallax: true,

      set: (patch) => set(patch),
      setSize: (key, size) => set((state) => ({ sizes: { ...state.sizes, [key]: size } })),
    }),
    { name: 'canopy.metro', storage: createJSONStorage(() => mmkvStorage) },
  ),
);

/** A tile's size: what you set, else wide if it's a Wide tile in Ratio, else the default. */
export function useTileSize(key: string): TileSize {
  const own = useMetroStore((state) => state.sizes[key]);
  const fallback = useMetroStore((state) => state.defaultSize);
  const wide = useTilesStore((state) => (state.tileSettings[key] ?? DEFAULT_TILE_SETTINGS).wide);
  return own ?? (wide ? 'wide' : fallback);
}

/** The same for many tiles at once (laying out a grid). */
export function useTileSizes(): (key: string) => TileSize {
  const sizes = useMetroStore((state) => state.sizes);
  const fallback = useMetroStore((state) => state.defaultSize);
  const settings = useTilesStore((state) => state.tileSettings);
  return (key) => sizes[key] ?? (settings[key]?.wide ? 'wide' : fallback);
}
