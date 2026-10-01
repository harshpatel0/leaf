import { useSyncExternalStore } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

/**
 * Coming home from another app, Android may have trimmed the images the launcher held (the Drawer's
 * recycled tiles showed blank icons). Every return from the background starts a new epoch; icons key
 * on it, so each reloads once from the disk / memory cache instead of staying blank.
 */
let epoch = 0;
let previous: AppStateStatus = AppState.currentState;
const listeners = new Set<() => void>();

AppState.addEventListener('change', (state) => {
  if (state === 'active' && previous === 'background') {
    epoch += 1;
    for (const listener of listeners) listener();
  }
  previous = state;
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useIconEpoch(): number {
  return useSyncExternalStore(subscribe, () => epoch);
}
