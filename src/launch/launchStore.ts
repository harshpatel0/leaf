import { AppState, type View } from 'react-native';
import { create } from 'zustand';

import { PageId } from '@/consts/pages';
import { useUiStore } from '@/data/uiStore';
import { bounce } from '@/launch/bounce';
import { haptics } from '@/utils/haptics';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Closing {
  pkg: string;
  iconUri: string | null;
  /** Where it collapses into: its tile, or the Leaf. */
  target: Rect;
  intoLeaf: boolean;
}

interface LaunchState {
  /** The close animation playing now (coming back home from an app). */
  closing: Closing | null;
}

export const useLaunchStore = create<LaunchState>()(() => ({ closing: null }));

/** The app last opened from Canopy, waiting for the trip back home. */
let pending: { pkg: string; iconUri: string | null; at: number } | null = null;
/** Stale after this - coming home much later shouldn't replay it. */
const PENDING_MAX_MS = 6 * 60 * 60 * 1000;
/** Ignore a "back" this soon after launching (the launch didn't happen). */
const MIN_AWAY_MS = 500;

/** Tiles on the Tiles page, by package - the spots an app can collapse back into. */
const tiles = new Map<string, Set<View>>();
let leaf: View | null = null;

export function registerAppTile(pkg: string, view: View | null, previous: View | null) {
  if (previous) tiles.get(pkg)?.delete(previous);
  if (!view) return;
  const set = tiles.get(pkg) ?? new Set<View>();
  set.add(view);
  tiles.set(pkg, set);
}

export function registerLeaf(view: View | null) {
  leaf = view;
}

export function recordLaunch(pkg: string, iconUri: string | null) {
  pending = { pkg, iconUri, at: Date.now() };
}

function measure(view: View): Promise<Rect | null> {
  return new Promise((resolve) => {
    try {
      view.measureInWindow((x, y, w, h) => resolve(w > 0 && h > 0 ? { x, y, w, h } : null));
    } catch {
      resolve(null);
    }
  });
}

/** Its tile, if Tiles is showing and the tile is on screen; otherwise the Leaf. */
async function findTarget(pkg: string, screen: { width: number; height: number }): Promise<{ rect: Rect; intoLeaf: boolean } | null> {
  if (useUiStore.getState().currentPage === PageId.Tiles) {
    for (const view of tiles.get(pkg) ?? []) {
      const rect = await measure(view);
      const onScreen = rect && rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= screen.width + 1 && rect.y + rect.h <= screen.height + 1;
      if (rect && onScreen) return { rect, intoLeaf: false };
    }
  }
  const rect = leaf ? await measure(leaf) : null;
  return rect ? { rect, intoLeaf: true } : null;
}

let started = false;

/**
 * Coming home after opening an app: the app collapses back into its tile (or
 * the Leaf) - or, with Settings → Close animation off, Android's own close is
 * left to play alone and the tile just dips and springs back when it lands.
 */
export function startLaunchReturnSync(getScreen: () => { width: number; height: number }) {
  if (started) return;
  started = true;
  AppState.addEventListener('change', (state) => {
    if (state !== 'active' || !pending) return;
    const { pkg, iconUri, at } = pending;
    pending = null;
    const away = Date.now() - at;
    if (away < MIN_AWAY_MS || away > PENDING_MAX_MS) return;
    void findTarget(pkg, getScreen()).then((found) => {
      if (!found) return;
      if (useUiStore.getState().closeAnimation) {
        useLaunchStore.setState({ closing: { pkg, iconUri, target: found.rect, intoLeaf: found.intoLeaf } });
      } else {
        bounce(found.intoLeaf ? 'leaf' : `app:${pkg}`);
        haptics.align();
      }
    });
  });
}
