import { useEffect } from 'react';
import { AppState } from 'react-native';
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
}

const MAX_NOTES = 3;
const NONE: AppFeed = { count: 0, notes: [] };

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
      { count: notes.length, notes: notes.sort((a, b) => b.postTime - a.postTime).slice(0, MAX_NOTES) },
    ]),
  );
}

const same = (a: AppFeed | undefined, b: AppFeed) => JSON.stringify(a) === JSON.stringify(b);

async function refresh() {
  if (AppState.currentState !== 'active') return;
  const access = await hasNotificationAccess().catch(() => false);
  const next = access ? buildFeed(await getActiveNotifications().catch(() => [])) : {};
  const current = useTileFeedStore.getState().byPackage;
  // Apps whose news hasn't changed keep the same object, so only the tiles that changed redraw.
  let changed = Object.keys(current).length !== Object.keys(next).length;
  for (const pkg of Object.keys(next)) {
    if (same(current[pkg], next[pkg])) next[pkg] = current[pkg];
    else changed = true;
  }
  if (changed) useTileFeedStore.setState({ byPackage: next });
}

/** Keeps the feed current while Metro's tiles are on screen. */
export function useTileFeedSync(): void {
  useEffect(() => {
    void refresh();
    const stop = onNotificationsChanged(() => void refresh());
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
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

/** One clock turns every live tile, so a screenful costs one timer. It runs only while Tiles is showing. */
const useBeatStore = create<{ beat: number }>(() => ({ beat: 0 }));
const BEAT_MS = 1000;
/** Beats a face stays up. */
const FACE_BEATS = 6;

export function useTileBeat(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') useBeatStore.setState((state) => ({ beat: state.beat + 1 }));
    }, BEAT_MS);
    return () => clearInterval(timer);
  }, [active]);
}

export function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/**
 * Which of a tile's `count` faces is up: 0 is its icon, then its news. Tiles turn at different moments
 * (going by `seed`). `origin` is set when something new arrives, to turn straight to it.
 */
export function useLiveFace(count: number, seed: string, origin: { beat: number; face: number } | null): number {
  const from = origin ?? { beat: -(hash(seed) % FACE_BEATS), face: 0 };
  return useBeatStore((state) => (count > 1 ? (from.face + Math.floor((state.beat - from.beat) / FACE_BEATS)) % count : 0));
}

export const currentBeat = () => useBeatStore.getState().beat;
