import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';

/** One shared minute clock, so every "25min ago" on screen updates together from a single timer. */
const useClockStore = create<{ now: number }>(() => ({ now: Date.now() }));

let started = false;

function start() {
  if (started) return;
  started = true;
  const tick = () => useClockStore.setState({ now: Date.now() });
  // Align to the minute boundary, then tick every minute.
  setTimeout(() => {
    tick();
    setInterval(tick, 60_000);
  }, 60_000 - (Date.now() % 60_000));
  AppState.addEventListener('change', (state) => state === 'active' && tick());
}

/** Current time, refreshed each minute and on return to foreground. */
export function useNow(): number {
  start();
  return useClockStore((state) => state.now);
}

/**
 * A shared second clock for things that visibly tick (a playing track's
 * position, a call timer). Runs only while something subscribes to it with
 * `active` true and the app is in front.
 */
const useSecondStore = create<{ now: number }>(() => ({ now: Date.now() }));
let secondSubscribers = 0;
let secondTimer: ReturnType<typeof setInterval> | null = null;

function retainSeconds(): () => void {
  secondSubscribers += 1;
  if (!secondTimer) {
    useSecondStore.setState({ now: Date.now() });
    secondTimer = setInterval(() => {
      if (AppState.currentState === 'active') useSecondStore.setState({ now: Date.now() });
    }, 1000);
  }
  return () => {
    secondSubscribers -= 1;
    if (secondSubscribers === 0 && secondTimer) {
      clearInterval(secondTimer);
      secondTimer = null;
    }
  };
}

export function useNowSeconds(active: boolean): number {
  useEffect(() => (active ? retainSeconds() : undefined), [active]);
  // Inactive callers don't listen at all - otherwise a paused timer would still
  // re-render every second while something else (a playing track) keeps the clock going.
  // Callers only read the time while active.
  return useSecondStore((state) => (active ? state.now : 0));
}

/**
 * The second clock, rounded down to `stepMs`: a caller re-renders once per step, not every second. For text that
 * counts down ("4 min") and shouldn't cost a render a second. Falls back to 0 while inactive, like [useNowSeconds].
 */
export function useNowEvery(active: boolean, stepMs: number): number {
  useEffect(() => (active ? retainSeconds() : undefined), [active]);
  return useSecondStore((state) => (active ? Math.floor(state.now / stepMs) * stepMs : 0));
}
