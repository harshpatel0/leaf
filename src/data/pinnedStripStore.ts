import { makeMutable } from 'react-native-reanimated';
import { create } from 'zustand';

/**
 * Shared state for the pinned strip when it's sticky (Settings → keep pinned
 * cards on screen): its height, so every page leaves room under it, and the
 * pinned-tiles tray's progress, so it can still fold away as the tray comes up.
 */
export const useStickyStripStore = create<{ height: number }>(() => ({ height: 0 }));

/** 0 = pinned tiles tucked away, 1 = tray up. Written by Tiles, read by the strip. */
export const trayProgress = makeMutable(0);

/** Top room a page leaves for the sticky strip (0 when it isn't sticky or is empty). */
export function useStickyStripSpace(): number {
  return useStickyStripStore((state) => state.height);
}

/** For what isn't a swipe on Tiles, such as LeafDesk's touchpad: `want` asks the tray up or away, and `up` is where it is. */
export const useTrayAsk = create<{ want: boolean | null; up: boolean }>(() => ({ want: null, up: false }));
