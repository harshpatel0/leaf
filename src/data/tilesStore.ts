import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { DEFAULT_DRAWER_ICON, type DrawerIconKey } from '@/consts/drawerIcons';
import { usePinnedStore } from '@/data/pinnedStore';
import { mmkvStorage } from '@/data/storage';

export interface Drawer {
  id: string;
  name: string;
  iconKey: DrawerIconKey;
  /** In display order. An app lives in at most one drawer. */
  packageNames: string[];
}

/** Per-app tile look. Classic = surface fill; Highlight = a brighter tile; Marker = filled with the accent. */
export type TileStyle = 'classic' | 'highlight' | 'marker';

export interface TileSettings {
  style: TileStyle;
  /** Spans two columns and shows shortcut chips. */
  wide: boolean;
}

export const DEFAULT_TILE_SETTINGS: TileSettings = { style: 'classic', wide: false };

interface TilesState {
  drawers: Drawer[];
  /** Only apps that differ from DEFAULT_TILE_SETTINGS have an entry. */
  tileSettings: Record<string, TileSettings>;
  /** Which drawers are expanded. Session state — never persisted. */
  openDrawerIds: string[];
  /** What the last swipe-down closed, so the next swipe-down restores it. Session state. */
  recentlyClosedDrawerIds: string[] | null;

  /** Returns the new drawer's id. */
  createDrawer: (name: string, iconKey?: DrawerIconKey) => string;
  renameDrawer: (id: string, name: string) => void;
  setDrawerIcon: (id: string, iconKey: DrawerIconKey) => void;
  deleteDrawer: (id: string) => void;
  moveDrawer: (id: string, delta: -1 | 1) => void;
  /** Replace a drawer's apps; any of them in another drawer move here. */
  setDrawerApps: (drawerId: string, packageNames: string[]) => void;
  /** Put an app in a drawer (appended), or take it out of all drawers with `null`. */
  moveAppToDrawer: (packageName: string, drawerId: string | null) => void;
  moveAppWithinDrawer: (drawerId: string, packageName: string, delta: -1 | 1) => void;
  /** Drag-to-reorder: put the app at `index` within its drawer. */
  moveAppToIndex: (drawerId: string, packageName: string, index: number) => void;

  setTileStyle: (packageName: string, style: TileStyle) => void;
  setTileWide: (packageName: string, wide: boolean) => void;

  toggleDrawer: (id: string) => void;
  /** Quick swipe-down: close all open drawers (remembering them) — or, if none are open, restore the remembered set. */
  collapseOrRestoreDrawers: () => void;
  /** Swipe-and-hold: temporarily show every drawer without touching the remembered set. */
  peekAllDrawers: () => void;
  /** Undo peekAllDrawers, returning to whatever was open before the peek. */
  endPeekAllDrawers: (previouslyOpenIds: string[]) => void;
}

let nextId = 0;
const makeId = () => `drawer_${Date.now()}_${nextId++}`;

function withoutApps(drawers: Drawer[], packageNames: Set<string>, exceptId?: string): Drawer[] {
  return drawers.map((drawer) =>
    drawer.id === exceptId || !drawer.packageNames.some((pkg) => packageNames.has(pkg))
      ? drawer
      : { ...drawer, packageNames: drawer.packageNames.filter((pkg) => !packageNames.has(pkg)) },
  );
}

function updateSettings(
  all: Record<string, TileSettings>,
  packageName: string,
  patch: Partial<TileSettings>,
): Record<string, TileSettings> {
  const next = { ...(all[packageName] ?? DEFAULT_TILE_SETTINGS), ...patch };
  const copy = { ...all };
  if (next.style === DEFAULT_TILE_SETTINGS.style && next.wide === DEFAULT_TILE_SETTINGS.wide) delete copy[packageName];
  else copy[packageName] = next;
  return copy;
}

function swap<T>(items: T[], from: number, delta: -1 | 1): T[] | null {
  const to = from + delta;
  if (from < 0 || to < 0 || to >= items.length) return null;
  const copy = [...items];
  [copy[from], copy[to]] = [copy[to], copy[from]];
  return copy;
}

export const useTilesStore = create<TilesState>()(
  persist(
    (set, get) => ({
      drawers: [],
      tileSettings: {},
      openDrawerIds: [],
      recentlyClosedDrawerIds: null,

      createDrawer: (name, iconKey = DEFAULT_DRAWER_ICON) => {
        const id = makeId();
        set((state) => ({ drawers: [...state.drawers, { id, name, iconKey, packageNames: [] }] }));
        return id;
      },

      renameDrawer: (id, name) =>
        set((state) => ({ drawers: state.drawers.map((d) => (d.id === id ? { ...d, name } : d)) })),

      setDrawerIcon: (id, iconKey) =>
        set((state) => ({ drawers: state.drawers.map((d) => (d.id === id ? { ...d, iconKey } : d)) })),

      deleteDrawer: (id) =>
        set((state) => ({
          drawers: state.drawers.filter((d) => d.id !== id),
          openDrawerIds: state.openDrawerIds.filter((openId) => openId !== id),
        })),

      moveDrawer: (id, delta) =>
        set((state) => {
          const drawers = swap(state.drawers, state.drawers.findIndex((d) => d.id === id), delta);
          return drawers ? { drawers } : state;
        }),

      setDrawerApps: (drawerId, packageNames) =>
        set((state) => {
          const unique = [...new Set(packageNames)];
          const drawers = withoutApps(state.drawers, new Set(unique), drawerId);
          return { drawers: drawers.map((d) => (d.id === drawerId ? { ...d, packageNames: unique } : d)) };
        }),

      moveAppToDrawer: (packageName, drawerId) =>
        set((state) => {
          const drawers = withoutApps(state.drawers, new Set([packageName]), drawerId ?? undefined);
          if (!drawerId) return { drawers };
          return {
            drawers: drawers.map((d) =>
              d.id === drawerId && !d.packageNames.includes(packageName)
                ? { ...d, packageNames: [...d.packageNames, packageName] }
                : d,
            ),
          };
        }),

      moveAppWithinDrawer: (drawerId, packageName, delta) =>
        set((state) => ({
          drawers: state.drawers.map((d) => {
            if (d.id !== drawerId) return d;
            const packageNames = swap(d.packageNames, d.packageNames.indexOf(packageName), delta);
            return packageNames ? { ...d, packageNames } : d;
          }),
        })),

      moveAppToIndex: (drawerId, packageName, index) =>
        set((state) => ({
          drawers: state.drawers.map((d) => {
            if (d.id !== drawerId || !d.packageNames.includes(packageName)) return d;
            const rest = d.packageNames.filter((pkg) => pkg !== packageName);
            const at = Math.max(0, Math.min(rest.length, index));
            return { ...d, packageNames: [...rest.slice(0, at), packageName, ...rest.slice(at)] };
          }),
        })),

      setTileStyle: (packageName, style) =>
        set((state) => ({ tileSettings: updateSettings(state.tileSettings, packageName, { style }) })),

      setTileWide: (packageName, wide) =>
        set((state) => ({ tileSettings: updateSettings(state.tileSettings, packageName, { wide }) })),

      toggleDrawer: (id) =>
        set((state) => ({
          openDrawerIds: state.openDrawerIds.includes(id)
            ? state.openDrawerIds.filter((openId) => openId !== id)
            : [...state.openDrawerIds, id],
          recentlyClosedDrawerIds: null,
        })),

      collapseOrRestoreDrawers: () => {
        const { openDrawerIds, recentlyClosedDrawerIds } = get();
        if (openDrawerIds.length > 0) {
          set({ openDrawerIds: [], recentlyClosedDrawerIds: openDrawerIds });
        } else if (recentlyClosedDrawerIds && recentlyClosedDrawerIds.length > 0) {
          set({ openDrawerIds: recentlyClosedDrawerIds, recentlyClosedDrawerIds: null });
        }
      },

      peekAllDrawers: () => set((state) => ({ openDrawerIds: state.drawers.map((d) => d.id) })),

      endPeekAllDrawers: (previouslyOpenIds) => set({ openDrawerIds: previouslyOpenIds }),
    }),
    {
      name: 'canopy.tiles',
      version: 2,
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (state) => ({ drawers: state.drawers, tileSettings: state.tileSettings }),
      // v1 kept drawers and standalone app tiles in one `tiles` list. Drawers carry
      // over; standalone apps become pinned items at the top of Tiles.
      migrate: (persisted, version) => {
        if (version < 2) {
          type V1Tile =
            | { type: 'app'; id: string; packageName: string }
            | { type: 'drawer'; id: string; name: string; packageNames: string[]; iconKey: DrawerIconKey };
          const tiles = ((persisted as { tiles?: V1Tile[] } | null)?.tiles ?? []) as V1Tile[];
          const drawers: Drawer[] = [];
          for (const tile of tiles) {
            if (tile.type === 'drawer') {
              drawers.push({ id: tile.id, name: tile.name, iconKey: tile.iconKey, packageNames: tile.packageNames });
            } else {
              usePinnedStore.getState().pin({ kind: 'app', packageName: tile.packageName });
            }
          }
          return { drawers, tileSettings: {} };
        }
        return persisted as Pick<TilesState, 'drawers' | 'tileSettings'>;
      },
    },
  ),
);

/** The drawer an app is in, if any. */
export function findDrawerOf(drawers: Drawer[], packageName: string): Drawer | undefined {
  return drawers.find((drawer) => drawer.packageNames.includes(packageName));
}
