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
  sendElsewhere,
  type MediaCommand,
  type NativeLiveNotification,
  type NativeMediaNotification,
  type NativeMediaSession,
} from '@/native/notifications';

interface LiveState {
  /** Notification access granted - without it there's nothing to show. */
  hasAccess: boolean;
  /** Ongoing notifications with a live signal, newest first. */
  live: NativeLiveNotification[];
  /** Media sessions, here and on your computers: playing first. */
  media: NativeMediaSession[];
  /** Those on this phone. */
  own: NativeMediaSession[];
  /** Those on computers, by which. They don't need notification access. */
  elsewhere: Record<string, NativeMediaSession[]>;
  /** The one you picked, by its key. */
  chosen: string | null;
  /** Media apps' own notifications: their buttons, and whether the playback is on another device. */
  mediaNotes: NativeMediaNotification[];
}

export const useLiveStore = create<LiveState>()(() => ({ hasAccess: false, live: [], media: [], own: [], elsewhere: {}, chosen: null, mediaNotes: [] }));

const isPlaying = (session: NativeMediaSession) => session.state === 'playing' || session.state === 'buffering';
const isThere = (session: NativeMediaSession) => session.state !== 'stopped' && session.state !== 'none';

/** What's playing first, and the phone's own before a computer's. */
export function mergeMedia(own: NativeMediaSession[], elsewhere: Record<string, NativeMediaSession[]>): NativeMediaSession[] {
  const all = [...own, ...Object.values(elsewhere).flat()];
  return [...all.filter(isPlaying), ...all.filter((session) => !isPlaying(session))];
}

/** Your pick, for as long as it's there. Once it isn't playing, something else that starts takes over again. */
export function keepChosen(chosen: string | null, before: NativeMediaSession[], now: NativeMediaSession[]): string | null {
  const picked = now.find((session) => session.key === chosen);
  if (!picked || !isThere(picked)) return null;
  const wasPlaying = new Set(before.filter(isPlaying).map((session) => session.key));
  return !isPlaying(picked) && now.some((session) => isPlaying(session) && !wasPlaying.has(session.key)) ? null : chosen;
}

function publish(change: Partial<Pick<LiveState, 'own' | 'elsewhere'>>) {
  useLiveStore.setState((state) => {
    const media = mergeMedia(change.own ?? state.own, change.elsewhere ?? state.elsewhere);
    return { ...change, media, chosen: keepChosen(state.chosen, state.media, media) };
  });
}

/** Everything playing on a computer, in place of what it had before, and how to press its buttons. */
export function setElsewhere(from: string, sessions: NativeMediaSession[], press?: (key: string, command: Exclude<MediaCommand, 'open'>, to: number | null) => boolean): void {
  sendElsewhere(from, press ?? null);
  const { [from]: _, ...others } = useLiveStore.getState().elsewhere;
  publish({ elsewhere: sessions.length > 0 ? { ...others, [from]: sessions } : others });
}

/** Has the Media card, and everything else that shows what's playing, show this one. */
export const chooseMedia = (key: string): void => useLiveStore.setState({ chosen: key });

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function refreshLive() {
  const live = await getLiveNotifications(useUiStore.getState().progressAsLive).catch(() => []);
  if (!sameJson(live, useLiveStore.getState().live)) useLiveStore.setState({ live });
}

async function refreshMedia() {
  const media = await getMediaSessions().catch(() => []);
  // Positions tick natively; only publish when something other than the clock changed.
  const strip = (sessions: NativeMediaSession[]) => sessions.map(({ capturedAt, positionMs, ...rest }) => rest);
  const mediaNotes = await getMediaNotifications().catch(() => []);
  // Read after the waits: another refresh may have published meanwhile.
  const current = useLiveStore.getState().own;
  if (!sameJson(mediaNotes, useLiveStore.getState().mediaNotes)) useLiveStore.setState({ mediaNotes });
  if (!sameJson(strip(media), strip(current))) publish({ own: media });
  else if (media.length > 0 && Math.abs((media[0]?.positionMs ?? 0) - (current[0]?.positionMs ?? 0)) > 3000) {
    // A seek (position jumped) - publish so the progress bar follows.
    useLiveStore.setState({ media });
  }
}

async function refreshAll() {
  const hasAccess = await hasNotificationAccess().catch(() => false);
  if (hasAccess !== useLiveStore.getState().hasAccess) useLiveStore.setState({ hasAccess });
  if (!hasAccess) {
    if (useLiveStore.getState().live.length || useLiveStore.getState().own.length) {
      useLiveStore.setState({ live: [], mediaNotes: [] });
      publish({ own: [] });
    }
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

export const visibleLive = (live: NativeLiveNotification[], media: NativeMediaSession[], hidden: string[]): NativeLiveNotification[] =>
  live.filter((item) => !hidden.includes(item.packageName) && !isMediaNotification(item, media));

/** The one to show: your pick, else the first. */
export const currentMedia = (media: NativeMediaSession[], chosen: string | null = null): NativeMediaSession | null =>
  media.find((session) => session.key === chosen && isThere(session)) ?? media.find(isThere) ?? null;

/**
 * Live notifications, minus apps hidden from the Live card - and minus a media app's own notification (Spotify
 * playing on another device): that belongs to the Media card, which shows its Like button and where it's playing.
 */
export function useVisibleLive(): NativeLiveNotification[] {
  const live = useLiveStore((state) => state.live);
  const media = useLiveStore((state) => state.media);
  const hidden = useUiStore((state) => state.liveHiddenPackages);
  return useMemo(() => visibleLive(live, media, hidden), [live, media, hidden]);
}

/**
 * The session to show: the one you picked, else what's playing, else the most recent paused one. "Hidden from Live" is the Live card's list and
 * has nothing to do with this: hiding an app there never takes it off the Media card.
 */
export function useCurrentMedia(): NativeMediaSession | null {
  return useLiveStore((state) => currentMedia(state.media, state.chosen));
}

/** Every session there is to pick from. */
export function useMediaSources(): NativeMediaSession[] {
  const media = useLiveStore((state) => state.media);
  return useMemo(() => media.filter(isThere), [media]);
}

export type MediaActionKind = 'like' | 'shuffle' | 'repeat' | 'other';

/** One of the music app's own buttons, read from its notification and sorted into what it does. */
export interface MediaAction {
  /** Where it comes from: a button on the app's media session (pressed through the session) or on its notification. */
  source: 'session' | 'notification';
  /** The session's custom action id (source 'session'). */
  action: string | null;
  /** The notification action to press (source 'notification'). */
  index: number;
  /** As the app words it ("Like", "Turn shuffle off"). */
  title: string;
  kind: MediaActionKind;
  /** It's switched on right now, going by the wording; null when the title doesn't say. */
  on: boolean | null;
  /** Repeat one rather than all. */
  one: boolean;
}

export interface MediaExtras {
  /** Playing on another device (Spotify Connect, a cast), and where when the app says. */
  remote: boolean;
  where: string | null;
  /** The notification to press the actions on. */
  key: string;
  /** The app's buttons beyond the card's own transport controls: Like, Shuffle, Repeat, and a few others. */
  actions: MediaAction[];
}

// "Add to Collection" / "Save to Your Library" are the same thing as Like (Spotify offers both), so they share the one heart.
const LIKE_WORDS = /like|heart|favou?rite|liked songs|collection|library/i;
const COLLECTION_WORDS = /collection|library/i;
/** Things the card shouldn't offer: the opposite of Like, and hide/block. */
const AVOID = /dislike|don'?t like|hide|block|not interested|don'?t play/i;
/** The card has these already (and a notification's close button is no use here). */
const TRANSPORT = /^(?:play|pause|previous|prev|next|skip(?: to)? (?:next|previous)|stop|close|dismiss)\b/i;
// Says it is liked NOW (the button would undo it): "Unlike", "Remove from Liked Songs". "Add to Liked Songs" says the opposite.
const IS_LIKED = /\b(?:unlike|remove|undo|saved|added)\b/i;
const SAYS_OFF = /\b(?:off|disable|turn off|stop|don'?t)\b/i;
const SAYS_ON = /\b(?:on|enable|turn on)\b/i;

/** Sorts a notification action by its wording. Wording is all there is, so what it can't tell (is shuffle on?) is left null. */
function classify(action: { source: 'session' | 'notification'; action: string | null; index: number; title: string }): MediaAction | null {
  const title = action.title.trim();
  if (!title || TRANSPORT.test(title) || AVOID.test(title)) return null;
  if (/shuffle/i.test(title)) return { ...action, kind: 'shuffle', on: SAYS_OFF.test(title) ? true : SAYS_ON.test(title) ? false : null, one: false };
  if (/repeat|loop/i.test(title)) {
    const one = /\b(?:one|track|song|1)\b/i.test(title);
    return { ...action, kind: 'repeat', on: SAYS_OFF.test(title) ? true : null, one };
  }
  if (LIKE_WORDS.test(title)) return { ...action, kind: 'like', on: IS_LIKED.test(title), one: false };
  return { ...action, kind: 'other', on: null, one: false };
}

/**
 * What the media app's notification adds to a session: where it's playing, and its own buttons (Like, Shuffle, Repeat...).
 * One of each kind (the first), the rest in the app's order. Null when there's nothing.
 */
export function useMediaExtras(session: NativeMediaSession): MediaExtras | null {
  const note = useLiveStore((state) => state.mediaNotes.find((n) => n.packageName === session.packageName) ?? null);
  return useMemo(() => {
    // The session's own buttons first (they're the app's real controls), then the notification's: one of each kind, the first seen.
    const raw = [
      ...(session.customActions ?? []).map((c, i) => ({ source: 'session' as const, action: c.action, index: i, title: c.name || c.action })),
      ...(note?.actions ?? []).map((a) => ({ source: 'notification' as const, action: null, index: a.index, title: a.title })),
    ];
    // The one called Like first: when there's also an "Add to Collection", the heart is the Like and the other is dropped.
    const ordered = raw.map((a, i) => ({ a, i })).sort((x, y) => Number(COLLECTION_WORDS.test(x.a.title)) - Number(COLLECTION_WORDS.test(y.a.title)) || x.i - y.i).map((x) => x.a);
    const seen = new Set<MediaActionKind>();
    const actions = ordered
      .map(classify)
      .filter((a): a is MediaAction => {
        if (!a) return false;
        if (a.kind !== 'other') {
          if (seen.has(a.kind)) return false;
          seen.add(a.kind);
        }
        return true;
      })
      .slice(0, 6);
    const remote = note?.remote ?? false;
    const where = remote && note?.subText && note.subText !== session.appLabel ? note.subText : null;
    if (!remote && actions.length === 0) return null;
    return { remote, where, key: note?.key ?? '', actions };
  }, [note, session.customActions, session.appLabel]);
}
