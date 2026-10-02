import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';

/** The gestures on a blank spot of Tiles that can be given a job. */
export type GestureKey = 'tap' | 'doubleTap' | 'swipeUp' | 'swipeUpHold' | 'swipeDown' | 'swipeDownHold';

export type GestureAction = 'none' | 'collapseDrawers' | 'peekDrawers' | 'togglePinned' | 'search' | 'assistant' | 'lock' | 'settings';

export const GESTURE_KEYS: GestureKey[] = ['tap', 'doubleTap', 'swipeUp', 'swipeUpHold', 'swipeDown', 'swipeDownHold'];

export const GESTURE_LABEL: Record<GestureKey, string> = {
  tap: 'Tap',
  doubleTap: 'Double tap',
  swipeUp: 'Swipe up',
  swipeUpHold: 'Swipe up and hold',
  swipeDown: 'Swipe down',
  swipeDownHold: 'Swipe down and hold',
};

export const GESTURE_ACTION_LABEL: Record<GestureAction, string> = {
  none: 'Nothing',
  collapseDrawers: 'Close / reopen drawers',
  peekDrawers: 'Peek every drawer while held',
  togglePinned: 'Pinned tiles up / away',
  search: 'Open search',
  assistant: 'Leaf Assistant',
  lock: 'Lock the screen',
  settings: 'Open settings',
};

/** Peeking lasts as long as the finger stays down, so it only makes sense on a hold. */
export const isHoldKey = (key: GestureKey) => key === 'swipeUpHold' || key === 'swipeDownHold';

export const actionsFor = (key: GestureKey): GestureAction[] =>
  (Object.keys(GESTURE_ACTION_LABEL) as GestureAction[]).filter((action) => action !== 'peekDrawers' || isHoldKey(key));

export const DEFAULT_GESTURES: Record<GestureKey, GestureAction> = {
  tap: 'none',
  // (Settings → Double tap to lock still works while this is Nothing.)
  doubleTap: 'none',
  swipeUp: 'none',
  swipeUpHold: 'none',
  swipeDown: 'collapseDrawers',
  swipeDownHold: 'peekDrawers',
};

interface GestureState {
  gestures: Record<GestureKey, GestureAction>;
  setGesture: (key: GestureKey, action: GestureAction) => void;
}

/** What each gesture on a blank spot of Tiles does. Persisted; part of a backup. */
export const useGestureStore = create<GestureState>()(
  persist(
    (set) => ({
      gestures: DEFAULT_GESTURES,
      setGesture: (key, action) => set((state) => ({ gestures: { ...state.gestures, [key]: action } })),
    }),
    {
      name: 'canopy.gestures',
      version: 1,
      storage: createJSONStorage(() => mmkvStorage),
      // A newer build may know more keys than an old backup: always start from the defaults.
      merge: (persisted, current) => ({
        ...current,
        gestures: { ...DEFAULT_GESTURES, ...((persisted as Partial<GestureState> | undefined)?.gestures ?? {}) },
      }),
    },
  ),
);
