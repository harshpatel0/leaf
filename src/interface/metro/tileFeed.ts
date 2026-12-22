import { useEffect } from 'react';
import { AppState, Dimensions, type View } from 'react-native';
import { create } from 'zustand';

import { getActiveNotifications, hasNotificationAccess, onNotificationsChanged, type NativeActiveNotification } from '@/native/notifications';

/** What live tiles show: each app's notifications, newest first. */

export interface TileNote {
  title: string;
  text: string;
  postTime: number;
}

export interface AppFeed {
  count: number;
  /** The newest few, for the tile's faces. */
  notes: TileNote[];
  /** When the newest one came in, if that was while you were looking: the tile turns to it. Else 0. */
  arrived: number;
}

const MAX_NOTES = 3;
const NONE: AppFeed = { count: 0, notes: [], arrived: 0 };

const useTileFeedStore = create<{ byPackage: Record<string, AppFeed> }>(() => ({ byPackage: {} }));

/** Groups what's in the shade by app. Leaves out what isn't news: ongoing things, players, and apps' own group summaries. */
export function buildFeed(notifications: NativeActiveNotification[]): Record<string, AppFeed> {
  const byPackage: Record<string, TileNote[]> = {};
  for (const n of notifications) {
    if (n.isOngoing || n.isGroupSummary || n.category === 'transport' || n.category === 'service') continue;
    const note = { title: n.title?.trim() ?? '', text: n.text?.trim() ?? '', postTime: n.postTime };
    if (!note.title && !note.text) continue;
    const list = (byPackage[n.packageName] ??= []);
    // Some apps post the same thing twice (one per channel, or a summary not marked as one).
    if (!list.some((other) => other.title === note.title && other.text === note.text)) list.push(note);
  }
  return Object.fromEntries(
    Object.entries(byPackage).map(([pkg, notes]) => [
      pkg,
      { count: notes.length, notes: notes.sort((a, b) => b.postTime - a.postTime).slice(0, MAX_NOTES), arrived: 0 },
    ]),
  );
}

const same = (a: AppFeed | undefined, b: AppFeed) => a?.count === b.count && JSON.stringify(a.notes) === JSON.stringify(b.notes);

/** `catchingUp`: what's found was already there (starting, or coming back to Leaf), so tiles don't all turn to it at once. */
async function refresh(catchingUp = false) {
  if (AppState.currentState !== 'active') return;
  const access = await hasNotificationAccess().catch(() => false);
  const next = access ? buildFeed(await getActiveNotifications().catch(() => [])) : {};
  const current = useTileFeedStore.getState().byPackage;
  // Apps whose news hasn't changed keep the same object, so only the tiles that changed redraw.
  let changed = Object.keys(current).length !== Object.keys(next).length;
  for (const pkg of Object.keys(next)) {
    if (same(current[pkg], next[pkg])) next[pkg] = current[pkg];
    else {
      changed = true;
      const newest = next[pkg].notes[0].postTime;
      const isNews = !catchingUp && newest > (current[pkg]?.notes[0].postTime ?? 0);
      next[pkg].arrived = isNews ? newest : (current[pkg]?.arrived ?? 0);
    }
  }
  if (changed) useTileFeedStore.setState({ byPackage: next });
}

/** Keeps the feed current while Metro's tiles are mounted. */
export function useTileFeedSync(): void {
  useEffect(() => {
    void refresh(true);
    const stop = onNotificationsChanged(() => void refresh());
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh(true);
    });
    return () => {
      stop();
      sub.remove();
    };
  }, []);
}

export function useAppFeed(packageName: string | null): AppFeed {
  return useTileFeedStore((state) => (packageName ? state.byPackage[packageName] : undefined) ?? NONE);
}

/** A tile with more than one face. */
export interface TurningTile {
  /** Takes every other turn (At a Glance). */
  lead: boolean;
  /** Where it is now, to tell whether it's on screen. */
  view: () => View | null;
  turn: () => void;
}

const turning = new Set<TurningTile>();
/** Every this often, one tile turns. Only ever one: a screenful turning together drops frames. */
const TURN_EVERY_MS = 2500;
/** After a scroll, tiles hold still this long. */
const SETTLE_MS = 700;
let movingUntil = 0;

/** Joins the rota. Returns how to leave it. */
export function joinTurns(tile: TurningTile): () => void {
  turning.add(tile);
  return () => {
    turning.delete(tile);
  };
}

/** The page is being scrolled (until told otherwise): nothing turns. */
export function holdTurns(moving: boolean): void {
  movingUntil = moving ? Infinity : Date.now() + SETTLE_MS;
}

const onScreen = (tile: TurningTile, height: number) =>
  new Promise<boolean>((resolve) => {
    const view = tile.view();
    if (!view) return resolve(false);
    view.measureInWindow((_x, y, _w, h) => resolve(h > 0 && y + h > 0 && y < height));
  });

/** Turns the live tiles on screen, one at a time and round in order. Runs only while Tiles is showing. */
export function useTileTurns(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let tick = 0;
    holdTurns(false);
    const next = async () => {
      if (AppState.currentState !== 'active' || Date.now() < movingUntil) return;
      const leadTurn = tick++ % 2 === 0;
      const tiles = [...turning].sort((a, b) => Number(b.lead === leadTurn) - Number(a.lead === leadTurn));
      const height = Dimensions.get('window').height;
      for (const tile of tiles) {
        if (!(await onScreen(tile, height))) continue;
        if (stopped || Date.now() < movingUntil || !turning.has(tile)) return;
        // To the back of the queue.
        turning.delete(tile);
        turning.add(tile);
        tile.turn();
        return;
      }
    };
    const timer = setInterval(() => void next(), TURN_EVERY_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [active]);
}

export function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}
