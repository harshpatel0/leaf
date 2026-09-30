import { useEffect, useMemo } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { useUiStore } from '@/data/uiStore';
import {
  getLiveNotifications,
  getMediaSessions,
  hasNotificationAccess,
  onMediaChanged,
  onNotificationsChanged,
  type NativeLiveNotification,
  type NativeMediaSession,
} from '@/native/notifications';

interface LiveState {
  /** Notification access granted - without it there's nothing to show. */
  hasAccess: boolean;
  /** Ongoing notifications with a live signal, newest first. */
  live: NativeLiveNotification[];
  /** Media sessions, playing first. */
  media: NativeMediaSession[];
}

export const useLiveStore = create<LiveState>()(() => ({ hasAccess: false, live: [], media: [] }));

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function refreshLive() {
  const live = await getLiveNotifications(useUiStore.getState().progressAsLive).catch(() => []);
  if (!sameJson(live, useLiveStore.getState().live)) useLiveStore.setState({ live });
}

async function refreshMedia() {
  const media = await getMediaSessions().catch(() => []);
  // Positions tick natively; only publish when something other than the clock changed.
  const strip = (sessions: NativeMediaSession[]) => sessions.map(({ capturedAt, positionMs, ...rest }) => rest);
  const current = useLiveStore.getState().media;
  if (!sameJson(strip(media), strip(current))) useLiveStore.setState({ media });
  else if (media.length > 0 && Math.abs((media[0]?.positionMs ?? 0) - (current[0]?.positionMs ?? 0)) > 3000) {
    // A seek (position jumped) - publish so the progress bar follows.
    useLiveStore.setState({ media });
  }
}

async function refreshAll() {
  const hasAccess = await hasNotificationAccess().catch(() => false);
  if (hasAccess !== useLiveStore.getState().hasAccess) useLiveStore.setState({ hasAccess });
  if (!hasAccess) {
    if (useLiveStore.getState().live.length || useLiveStore.getState().media.length) useLiveStore.setState({ live: [], media: [] });
    return;
  }
  await Promise.all([refreshLive(), refreshMedia()]);
}

let started = false;

/**
 * Keeps the Live card's data current: native pushes an event on every
 * notification / media change, and we re-check when Canopy comes back to the
 * front (access may have just been granted).
 */
export function startLiveSync(): void {
  if (started) return;
  started = true;
  void refreshAll();
  useUiStore.subscribe((state, prev) => {
    if (state.progressAsLive !== prev.progressAsLive) void refreshLive();
  });
  // In the background nothing's on screen to update (coming back refreshes it all):
  // a cast or a download ticking away mustn't keep re-rendering Leaf while it's away.
  onNotificationsChanged(() => {
    if (AppState.currentState === 'active') void refreshLive();
  });
  onMediaChanged(() => {
    if (AppState.currentState === 'active') void refreshMedia();
  });
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void refreshAll();
  });
}

/** While live things are on screen: refresh this often, in case an app's update doesn't fire an event. */
const LIVE_POLL_MS = 2000;
let pollers = 0;
let pollTimer: ReturnType<typeof setInterval> | null = null;

function retainPolling(): () => void {
  pollers += 1;
  if (!pollTimer) {
    pollTimer = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      void refreshLive();
      void refreshMedia();
    }, LIVE_POLL_MS);
  }
  return () => {
    pollers -= 1;
    if (pollers === 0 && pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };
}

/** Poll live data every couple of seconds while `active` (a Live card / pinned line is showing). */
export function useLivePolling(active: boolean): void {
  useEffect(() => (active ? retainPolling() : undefined), [active]);
}

/** Live notifications, minus apps hidden from the Live card. */
export function useVisibleLive(): NativeLiveNotification[] {
  const live = useLiveStore((state) => state.live);
  const hidden = useUiStore((state) => state.liveHiddenPackages);
  return useMemo(() => live.filter((item) => !hidden.includes(item.packageName)), [live, hidden]);
}

/** The session to show: playing first, else the most recent paused one (hidden apps skipped). */
export function useCurrentMedia(): NativeMediaSession | null {
  const hidden = useUiStore((state) => state.liveHiddenPackages);
  return useLiveStore(
    (state) =>
      state.media.find(
        (session) => session.state !== 'stopped' && session.state !== 'none' && !hidden.includes(session.packageName),
      ) ?? null,
  );
}
