import * as Application from 'expo-application';
import { Directory, File, Paths } from 'expo-file-system';
import { startActivityAsync } from 'expo-intent-launcher';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { LEAF_UPDATE_URL, LEAF_UPDATES } from '../../updates';
import { NEWEST_LEAF } from '@/consts/links';
import { persistStorage } from '@/data/storage';
import { useUiStore } from '@/data/uiStore';
import { canUpdateQuietly, installUpdateNow, installUpdateWhenAway, mayInstallUpdates, onUpdateSaid, stageUpdate, type UpdateSaid } from '@/native/apps';
import type { UpdateStep } from '@/updates/glance';
import { isNewer, ownPlace, readRelease, type LeafRelease } from '@/updates/release';

const own = LEAF_UPDATE_URL ? ownPlace(LEAF_UPDATE_URL) : null;

const DAY_MS = 24 * 3600_000;
/** After one that failed. */
const AGAIN_MS = 3600_000;
const WAIT_MS = 15_000;

interface UpdateState {
  /** Looks once a day by itself. */
  on: boolean;
  /** When it may next do that. */
  nextAt: number;
  /** The newest there was, last time. */
  newest: LeafRelease | null;
  /** The version you said yes to, until it's in. */
  wanted: string | null;
  /** The one that just went in, and when, for At a Glance to say so. */
  have: { version: string; at: number } | null;
  /** Below, nothing is saved. */
  looking: boolean;
  /** How much of it has downloaded, from 0 to 1. Null: it isn't. */
  getting: number | null;
  step: UpdateStep;
  /** How the last thing you asked for went, when there's something to say. */
  said: string | null;
}

export const useUpdateStore = create<UpdateState>()(
  persist((): UpdateState => ({ on: true, nextAt: 0, newest: null, wanted: null, have: null, looking: false, getting: null, step: null, said: null }), {
    name: 'canopy.updates.v1',
    storage: persistStorage(),
    partialize: ({ on, nextAt, newest, wanted, have }) => ({ on, nextAt, newest, wanted, have }) as UpdateState,
  }),
);

const set = useUpdateStore.setState;

export const thisVersion = Application.nativeApplicationVersion ?? '0.0.0';

/** A Leaf newer than this one that this phone can run, if there is one. */
export const updateFor = ({ newest }: Pick<UpdateState, 'newest'>): LeafRelease | null => (LEAF_UPDATES && newest && isNewer(newest.version, thisVersion) && runsHere(newest) ? newest : null);

const runsHere = ({ minAndroid }: LeafRelease) => Number(Platform.Version) >= minAndroid;

const wordsFor = (newest: LeafRelease) =>
  updateFor({ newest }) ? null : isNewer(newest.version, thisVersion) ? `Leaf ${newest.version} is out, but it needs a newer Android than this phone has.` : 'You have the newest Leaf.';

/** Asks GitHub for the newest Leaf. `quietly`: nobody asked, so a failure isn't mentioned. */
export async function lookForUpdate(quietly = false): Promise<void> {
  if (!LEAF_UPDATES || useUpdateStore.getState().looking) return;
  set({ looking: true, said: null });
  const stop = new AbortController();
  const late = setTimeout(() => stop.abort(), WAIT_MS);
  try {
    const answer = await fetch(own?.newest ?? NEWEST_LEAF, { signal: stop.signal, cache: 'no-store' });
    const newest = answer.ok ? readRelease(await answer.json(), own?.from) : null;
    if (!newest) throw new Error();
    // One waiting to go in is no longer the newest.
    if (newest.version !== useUpdateStore.getState().newest?.version) set({ step: null, wanted: null });
    set({ newest, nextAt: Date.now() + DAY_MS, said: quietly ? null : wordsFor(newest) });
  } catch {
    set({ nextAt: Date.now() + AGAIN_MS, said: quietly ? null : 'Couldn’t look for updates. Try again later.' });
  } finally {
    clearTimeout(late);
    set({ looking: false });
  }
}

const folder = () => new Directory(Paths.cache, 'updates');

/** So an update that's been installed doesn't stay behind. */
function clear() {
  try {
    if (folder().exists) folder().delete();
  } catch {
    // The phone clears it when it needs the room.
  }
}

const VIEW = 'android.intent.action.VIEW';
const APK = 'application/vnd.android.package-archive';
/** FLAG_GRANT_READ_URI_PERMISSION, for Android's installer to read it, and FLAG_ACTIVITY_NEW_TASK, as Leaf's own goes when Leaf is replaced. */
const MAY_READ = 0x10000001;

const fileFor = ({ version }: LeafRelease) => new File(folder(), `Leaf-${version}.apk`);
const whole = (file: File, { size }: LeafRelease) => file.exists && file.size === size;

/** Null when it didn't download. */
async function download(release: LeafRelease): Promise<File | null> {
  try {
    folder().create({ intermediates: true, idempotent: true });
    const file = fileFor(release);
    if (whole(file, release)) return file;
    let shown = 0;
    await File.downloadFileAsync(release.url, file, {
      idempotent: true,
      onProgress: ({ bytesWritten }) => {
        const part = Math.min(1, bytesWritten / release.size);
        if (part - shown < 0.01) return;
        shown = part;
        set({ getting: part });
      },
    });
    if (whole(file, release)) return file;
  } catch {
    // Said by whoever asked.
  }
  clear();
  return null;
}

/**
 * Downloads the newest Leaf, which then goes in while you're in another app, or `now`. Android only installs it if it's signed with the same key
 * as this one. That's what makes it safe, so Leaf only checks that all of it came. Before Android 12, Android asks you once you finish it.
 */
export async function installUpdate(now = false): Promise<void> {
  const release = updateFor(useUpdateStore.getState());
  if (!release || useUpdateStore.getState().getting !== null) return;
  if (canUpdateQuietly() && !mayInstallUpdates()) {
    set({ step: 'allow', said: null });
    return;
  }
  set({ getting: 0, said: null, step: null, wanted: release.version });
  const file = await download(release);
  if (!file) {
    set({ getting: null, wanted: null, said: 'The update didn’t download. Try again.' });
    return;
  }
  try {
    if (canUpdateQuietly()) {
      const id = await stageUpdate(file.uri);
      set({ getting: null, step: 'waiting' });
      if (now) installUpdateNow(id);
      else installUpdateWhenAway(id);
    } else if (!now) {
      set({ getting: null, wanted: null, step: 'asks' });
    } else {
      set({ getting: null, wanted: null });
      await startActivityAsync(VIEW, { data: file.contentUri, type: APK, flags: MAY_READ });
    }
  } catch {
    set({ getting: null, wanted: null, step: null, said: 'Your phone wouldn’t open the update. Get it from Leaf’s website instead.' });
  }
}

/** Where Android lets you allow it, which is only needed once. Leaf carries on when you're back. */
export function allowUpdates(): void {
  void startActivityAsync('android.settings.MANAGE_UNKNOWN_APP_SOURCES', { data: `package:${Application.applicationId}` }).catch(() => {});
}

const WHY: Record<Exclude<UpdateSaid, 'asks'>, string | null> = {
  stopped: null,
  full: 'Your phone doesn’t have room for the update. Make some, then try again.',
  failed: 'Your phone wouldn’t install the update. Get it from Leaf’s website instead.',
};

/** Looks once a day while Leaf is used, carries on with an update you'd said yes to, and clears away the last one. */
export function startUpdateSync(): void {
  if (canUpdateQuietly()) onUpdateSaid((what) => set(what === 'asks' ? { step: 'asks', wanted: null } : { step: null, wanted: null, said: WHY[what] }));
  const release = updateFor(useUpdateStore.getState());
  if (!release) clear();
  const { wanted } = useUpdateStore.getState();
  const goOn = wanted !== null && wanted === release?.version && whole(fileFor(release), release);
  if (wanted && !goOn) set({ wanted: null });
  const look = () => {
    const { on, nextAt } = useUpdateStore.getState();
    if (!__DEV__ && on && Date.now() >= nextAt && useUiStore.getState().onboarded) void lookForUpdate(true);
  };
  // Not while Leaf is still drawing itself.
  setTimeout(() => {
    if (goOn) void installUpdate();
    look();
  }, 10_000);
  AppState.addEventListener('change', (state) => {
    if (state !== 'active') return;
    if (useUpdateStore.getState().step === 'allow' && mayInstallUpdates()) void installUpdate();
    look();
  });
}
