import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

/** One listener for the whole app, however many cards ask. */
const listeners = new Set<() => void>();
let started = false;

function subscribe(listener: () => void): () => void {
  if (!started) {
    started = true;
    AppState.addEventListener('change', () => listeners.forEach((fn) => fn()));
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const isActive = () => AppState.currentState === 'active';

/** Whether Canopy is in front (not behind another app, not screen-off). */
export function useAppActive(): boolean {
  return useSyncExternalStore(subscribe, isActive);
}
