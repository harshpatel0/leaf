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
