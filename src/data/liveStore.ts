import { useEffect, useMemo } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { useUiStore } from '@/data/uiStore';
import {
  getLiveNotifications,
  getMediaNotifications,
  getMediaSessions,
  hasNotificationAccess,
  onMediaChanged,
  onNotificationsChanged,
  type NativeLiveNotification,
  type NativeMediaNotification,
  type NativeMediaSession,
} from '@/native/notifications';

interface LiveState {
  /** Notification access granted - without it there's nothing to show. */
  hasAccess: boolean;
  /** Ongoing notifications with a live signal, newest first. */
  live: NativeLiveNotification[];
  /** Media sessions, playing first. */
  media: NativeMediaSession[];
  /** Media apps' own notifications: their buttons, and whether the playback is on another device. */
  mediaNotes: NativeMediaNotification[];
}

export const useLiveStore = create<LiveState>()(() => ({ hasAccess: false, live: [], media: [], mediaNotes: [] }));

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
  const mediaNotes = await getMediaNotifications().catch(() => []);
  if (!sameJson(mediaNotes, useLiveStore.getState().mediaNotes)) useLiveStore.setState({ mediaNotes });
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
    if (useLiveStore.getState().live.length || useLiveStore.getState().media.length) useLiveStore.setState({ live: [], media: [], mediaNotes: [] });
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
    if (AppState.currentState === 'active') {
      void refreshLive();
      void refreshMedia();
    }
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

/** Re-read the media apps' buttons soon (after pressing one, so Like becomes Unlike). */
export function refreshMediaSoon(): void {
  setTimeout(() => void refreshMedia(), 700);
}

/**
 * Cast hosts (the Google Home app, Play services): they post the notification for a Nest Hub or Chromecast on the network, which
 * is how what a speaker is playing reaches the phone. That always belongs on Live - it's another device's playback, not an
 * app's session here - so the filter below never touches it. (Same list as the native side.)
 */
const CAST_HOSTS = ['com.google.android.apps.chromecast.app', 'com.google.android.gms'];

/** A media app's notification that the Media card already covers: the app has a media session, so the card has its controls. */
const isMediaNotification = (item: NativeLiveNotification, media: NativeMediaSession[]) =>
  !CAST_HOSTS.includes(item.packageName) && media.some((m) => m.packageName === item.packageName && (item.category === 'transport' || item.title === m.title));

/**
 * Live notifications, minus apps hidden from the Live card - and minus a media app's own notification (Spotify
 * playing on another device): that belongs to the Media card, which shows its Like button and where it's playing.
 */
export function useVisibleLive(): NativeLiveNotification[] {
  const live = useLiveStore((state) => state.live);
  const media = useLiveStore((state) => state.media);
  const hidden = useUiStore((state) => state.liveHiddenPackages);
  return useMemo(() => live.filter((item) => !hidden.includes(item.packageName) && !isMediaNotification(item, media)), [live, media, hidden]);
}

/**
 * The session to show: playing first, else the most recent paused one. "Hidden from Live" is the Live card's list and
 * has nothing to do with this: hiding an app there never takes it off the Media card.
 */
export function useCurrentMedia(): NativeMediaSession | null {
  return useLiveStore((state) => state.media.find((session) => session.state !== 'stopped' && session.state !== 'none') ?? null);
}

export interface MediaExtras {
  /** Playing on another device (Spotify Connect, a cast), and where when the app says. */
  remote: boolean;
  where: string | null;
  /** The app's own Like / Unlike button, when it has one. */
  like: { key: string; index: number; liked: boolean; title: string } | null;
}

const LIKE_WORDS = /like|heart|favou?rite|liked songs/i;
const NOT_LIKE = /dislike|don'?t like|hide/i;
const IS_LIKED = /unlike|remove|saved|liked|added|undo/i;

/** What the media app's notification adds to a session: where it's playing, and its Like button. Null when nothing. */
export function useMediaExtras(session: NativeMediaSession): MediaExtras | null {
  const note = useLiveStore((state) => state.mediaNotes.find((n) => n.packageName === session.packageName) ?? null);
  return useMemo(() => {
    if (!note) return null;
    const action = note.actions.find((a) => LIKE_WORDS.test(a.title) && !NOT_LIKE.test(a.title));
    const where = note.remote && note.subText && note.subText !== session.appLabel ? note.subText : null;
    if (!note.remote && !action) return null;
    return {
      remote: note.remote,
      where,
      like: action ? { key: note.key, index: action.index, liked: IS_LIKED.test(action.title), title: action.title } : null,
    };
  }, [note, session.appLabel]);
}
