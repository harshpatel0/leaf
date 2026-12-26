import * as Application from 'expo-application';
import { Directory, File, Paths } from 'expo-file-system';
import { startActivityAsync } from 'expo-intent-launcher';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { NEWEST_LEAF } from '@/consts/links';
import { persistStorage } from '@/data/storage';
import { useUiStore } from '@/data/uiStore';
import { isNewer, readRelease, type LeafRelease } from '@/updates/release';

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
  /** Below, nothing is saved. */
  looking: boolean;
  /** How much of it has downloaded, from 0 to 1. Null: it isn't. */
  getting: number | null;
  /** How the last thing you asked for went, when there's something to say. */
  said: string | null;
}

export const useUpdateStore = create<UpdateState>()(
  persist((): UpdateState => ({ on: true, nextAt: 0, newest: null, looking: false, getting: null, said: null }), {
    name: 'canopy.updates.v1',
    storage: persistStorage(),
    partialize: ({ on, nextAt, newest }) => ({ on, nextAt, newest }) as UpdateState,
  }),
);

const set = useUpdateStore.setState;

export const thisVersion = Application.nativeApplicationVersion ?? '0.0.0';

/** A Leaf newer than this one that this phone can run, if there is one. */
export const updateFor = ({ newest }: Pick<UpdateState, 'newest'>): LeafRelease | null => (newest && isNewer(newest.version, thisVersion) && runsHere(newest) ? newest : null);

const runsHere = ({ minAndroid }: LeafRelease) => Number(Platform.Version) >= minAndroid;

const wordsFor = (newest: LeafRelease) =>
  updateFor({ newest }) ? null : isNewer(newest.version, thisVersion) ? `Leaf ${newest.version} is out, but it needs a newer Android than this phone has.` : 'You have the newest Leaf.';

/** Asks GitHub for the newest Leaf. `quietly`: nobody asked, so a failure isn't mentioned. */
export async function lookForUpdate(quietly = false): Promise<void> {
  if (useUpdateStore.getState().looking) return;
  set({ looking: true, said: null });
  const stop = new AbortController();
  const late = setTimeout(() => stop.abort(), WAIT_MS);
  try {
    const answer = await fetch(NEWEST_LEAF, { signal: stop.signal, cache: 'no-store' });
    const newest = answer.ok ? readRelease(await answer.json()) : null;
    if (!newest) throw new Error();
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
/** FLAG_GRANT_READ_URI_PERMISSION: for Android's installer to read it. */
const MAY_READ = 1;

/**
 * Downloads the newest Leaf and hands it to Android, which asks you, and only installs it if it's signed with the same key as this one.
 * That's what makes it safe, so Leaf only checks that all of it came.
 */
export async function installUpdate(): Promise<void> {
  const release = updateFor(useUpdateStore.getState());
  if (!release || useUpdateStore.getState().getting !== null) return;
  set({ getting: 0, said: null });
  let file: File;
  try {
    folder().create({ intermediates: true, idempotent: true });
    file = new File(folder(), `Leaf-${release.version}.apk`);
    if (!file.exists || file.size !== release.size) {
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
      if (file.size !== release.size) throw new Error();
    }
  } catch {
    clear();
    set({ getting: null, said: 'The update didn’t download. Try again.' });
    return;
  }
  set({ getting: null });
  try {
    await startActivityAsync(VIEW, { data: file.contentUri, type: APK, flags: MAY_READ });
  } catch {
    set({ said: 'Your phone wouldn’t open the update. Get it from Leaf’s website instead.' });
  }
}

/** Looks once a day while Leaf is used, and clears away the last update. */
export function startUpdateSync(): void {
  if (!updateFor(useUpdateStore.getState())) clear();
  const look = () => {
    const { on, nextAt } = useUpdateStore.getState();
    if (!__DEV__ && on && Date.now() >= nextAt && useUiStore.getState().onboarded) void lookForUpdate(true);
  };
  // Not while Leaf is still drawing itself.
  setTimeout(look, 10_000);
  AppState.addEventListener('change', (state) => state === 'active' && look());
}
