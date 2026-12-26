import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { PRESET_BACKGROUNDS, presetFullUrl, type PresetBackground } from '@/consts/backgrounds';
import { serviceKey, useServiceKey } from '@/data/connectionsStore';
import { persistStorage } from '@/data/storage';
import {
  BUILT_IN_UNSPLASH_KEY,
  creditFor,
  trackUnsplashDownload,
  unsplashScreenUrl,
  type UnsplashCredit,
  type UnsplashPhoto,
} from '@/data/unsplash';
import { toast } from '@/ui/toast';
import { exportSystemWallpaper, getImageSeed, hasAllFilesAccess, requestAllFilesAccess } from '@/native/apps';

/**
 * What Canopy draws behind everything in Light/Dark:
 * - `system`: your own wallpaper, copied from the system (needs All-files access).
 * - `photo`: a picture you chose, copied into Canopy's storage.
 * - `none`: nothing - the system wallpaper shows through the window, but Android
 *   won't let apps blur it, so surfaces fall back to plain tints.
 * Only what Canopy draws itself can be blurred.
 */
export type BackgroundSource = 'none' | 'system' | 'photo';

interface BackgroundState {
  source: BackgroundSource;
  /** Copy of the chosen photo (yours or a built-in one) in Canopy's documents. */
  photoUri: string | null;
  /** Which built-in background `photoUri` is, if it is one. */
  presetId: string | null;
  /** Who took `photoUri`, if it came from an Unsplash search. */
  unsplash: UnsplashCredit | null;
  /** The whole photo that `photoUri` (`of`) is a crop of, for LeafDesk (wideBackground.ts). */
  wide: { of: string; uri: string } | null;
  /** Unsplash photo currently downloading. Session only. */
  unsplashDownloadingId: string | null;
  /** Built-in background currently downloading. Session only. */
  downloadingId: string | null;
  /** Dominant colour of the picture drawn (Material You theme); null = none / not read yet. */
  seed: string | null;
  /** Latest export of the system wallpaper. */
  systemUri: string | null;
  /** Asked for All-files access and waiting for the user to come back from Settings. */
  awaitingAccess: boolean;

  setSource: (source: BackgroundSource) => void;
  /** Opens the photo picker; resolves true if a photo was chosen and applied. */
  pickPhoto: () => Promise<boolean>;
  /** Downloads a built-in background (once) and uses it. Resolves false on failure. */
  choosePreset: (preset: PresetBackground) => Promise<boolean>;
  /** Downloads a photo from an Unsplash search and uses it. Resolves false on failure. */
  chooseUnsplash: (photo: UnsplashPhoto) => Promise<boolean>;
  /** Switch to the system wallpaper - asks for access first if needed. */
  /** Saves a generated wallpaper (PNG as base64) and uses it; `spec` ("style:seed:tone") is kept so the generator reopens on it. */
  chooseGenerated: (pngBase64: string, spec: string) => boolean;
  switchToSystemWallpaper: () => Promise<void>;
  refreshSystemWallpaper: () => Promise<boolean>;
}

/** Counts choices of a picture, so a slow download can tell that a later one was made. */
let latestPick = 0;

export const useBackgroundStore = create<BackgroundState>()(
  persist(
    (set, get) => ({
      source: 'none',
      photoUri: null,
      presetId: null,
      unsplash: null,
      wide: null,
      unsplashDownloadingId: null,
      downloadingId: null,
      seed: null,
      systemUri: null,
      awaitingAccess: false,

      setSource: (source) => set({ source }),

      pickPhoto: async () => {
        try {
          const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
          if (result.canceled || !result.assets[0]) return false;
          // Copy it in, so the background survives the original being moved or deleted.
          const target = new File(Paths.document, `canopy-background-${Date.now()}.jpg`);
          await new File(result.assets[0].uri).copy(target);
          replacePhoto(target.uri, null);
          return true;
        } catch (e) {
          toast(`Couldn’t use that photo: ${e instanceof Error ? e.message : 'unknown error'}`, true);
          return false;
        }
      },

      choosePreset: async (preset) => {
        // Tapped again while it's still coming down: the half-written file must not be taken for the picture.
        if (get().downloadingId === preset.id) return false;
        set({ downloadingId: preset.id });
        const pick = ++latestPick;
        try {
          const target = new File(Paths.document, `canopy-background-preset-${preset.id}.jpg`);
          // A copy left empty by an earlier failed try would otherwise be taken for the picture.
          if (target.exists && target.size === 0) target.delete();
          if (!target.exists) {
            if (preset.source === 'bundled') {
              // Shipped with the app: resolve the bundled picture to a file, then copy it in.
              await new File(await bundledFile(preset.image)).copy(target);
              if (!target.exists || target.size === 0) throw new Error('the copy came out empty');
            } else {
              await File.downloadFileAsync(presetFullUrl(preset), target);
            }
          }
          // Something else was chosen while this one downloaded: the last choice stands.
          if (pick === latestPick) replacePhoto(target.uri, preset.id);
          return true;
        } catch (e) {
          // Don't leave half a file behind to be mistaken for the picture next time.
          try {
            const partial = new File(Paths.document, `canopy-background-preset-${preset.id}.jpg`);
            if (partial.exists) partial.delete();
          } catch {}
          toast(`Couldn’t set that wallpaper: ${e instanceof Error ? e.message : 'unknown error'}`, true);
          return false;
        } finally {
          if (get().downloadingId === preset.id) set({ downloadingId: null });
        }
      },

      chooseUnsplash: async (photo) => {
        const key = unsplashKey();
        if (!key) return false;
        set({ unsplashDownloadingId: photo.id });
        const pick = ++latestPick;
        const target = new File(Paths.document, `canopy-background-unsplash-${photo.id}.jpg`);
        try {
          if (!target.exists) {
            try {
              await File.downloadFileAsync(unsplashScreenUrl(photo), target);
            } catch (e) {
              // Don't leave half a file behind to be mistaken for the picture next time.
              if (target.exists) target.delete();
              throw e;
            }
          }
          trackUnsplashDownload(photo, key);
          if (pick === latestPick) replacePhoto(target.uri, null, creditFor(photo));
          return true;
        } catch {
          return false;
        } finally {
          if (get().unsplashDownloadingId === photo.id) set({ unsplashDownloadingId: null });
        }
      },

      chooseGenerated: (pngBase64, spec) => {
        try {
          const target = new File(Paths.document, `canopy-background-gen-${Date.now()}.png`);
          target.write(pngBase64, { encoding: 'base64' });
          if (!target.exists || target.size === 0) throw new Error('the picture came out empty');
          replacePhoto(target.uri, `gen:${spec}`);
          return true;
        } catch (e) {
          toast(`Couldn’t save that wallpaper: ${e instanceof Error ? e.message : 'unknown error'}`, true);
          return false;
        }
      },

      switchToSystemWallpaper: async () => {
        if (!hasAllFilesAccess()) {
          set({ awaitingAccess: true });
          requestAllFilesAccess();
          return;
        }
        if (await get().refreshSystemWallpaper()) set({ source: 'system' });
      },

      refreshSystemWallpaper: async () => {
        if (!hasAllFilesAccess()) return false;
        const exported = await exportSystemWallpaper().catch(() => null);
        if (!exported) return false;
        if (exported.uri !== get().systemUri) set({ systemUri: exported.uri });
        return true;
      },
    }),
    {
      name: 'canopy.background',
      storage: persistStorage(),
      partialize: (state) => ({
        source: state.source,
        photoUri: state.photoUri,
        presetId: state.presetId,
        unsplash: state.unsplash,
        wide: state.wide,
        systemUri: state.systemUri,
        seed: state.seed,
      }),
    },
  ),
);

/**
 * A bundled picture as a file. In a release build Asset.fromModule() says a picture is already downloaded and gives its resource
 * name (`assets_backgrounds_diani`), which only an Image can open. A fresh Asset for the same place is really written out.
 */
async function bundledFile(picture: number): Promise<string> {
  const { name, type, hash, uri } = Asset.fromModule(picture);
  const { localUri } = await new Asset({ name, type, hash, uri }).downloadAsync();
  if (!localUri) throw new Error('the bundled picture has no file');
  return localUri;
}

/** Switch to a new photo file and delete the one it replaces. */
function replacePhoto(uri: string, presetId: string | null, unsplash: UnsplashCredit | null = null): void {
  latestPick += 1;
  const { photoUri: previous, wide } = useBackgroundStore.getState();
  const same = previous === uri;
  useBackgroundStore.setState({ source: 'photo', photoUri: uri, presetId, unsplash, wide: same ? wide : null });
  for (const old of same ? [] : [previous, wide?.uri]) {
    if (!old) continue;
    try {
      new File(old).delete();
    } catch {
      // Already gone.
    }
  }
}

/** The Unsplash key to search with: yours from Connections, else one built into the app. */
export function unsplashKey(): string | null {
  return serviceKey('unsplash') ?? BUILT_IN_UNSPLASH_KEY;
}

export function useUnsplashKey(): string | null {
  return useServiceKey('unsplash') ?? BUILT_IN_UNSPLASH_KEY;
}

/** The picture to draw, if any. */
export function useBackgroundUri(): string | null {
  return useBackgroundStore((state) =>
    state.source === 'photo' ? state.photoUri : state.source === 'system' ? state.systemUri : null,
  );
}

const drawnUri = (state: BackgroundState) =>
  state.source === 'photo' ? state.photoUri : state.source === 'system' ? state.systemUri : null;

// Re-read the seed colour whenever the picture changes.
useBackgroundStore.subscribe((state, prev) => {
  const uri = drawnUri(state);
  if (uri === drawnUri(prev)) return;
  if (!uri) return useBackgroundStore.setState({ seed: null });
  getImageSeed(uri).then((seed) => {
    if (drawnUri(useBackgroundStore.getState()) === uri) useBackgroundStore.setState({ seed });
  });
});

function isMissing(uri: string | null): boolean {
  try {
    return uri !== null && !new File(uri).exists;
  } catch {
    return false;
  }
}

/**
 * A backup restored on another phone (or an older one, whose picture has been replaced since) names a picture that
 * isn't here, which would draw as a blank page: fetch a built-in one again, else go back to see-through.
 */
async function dropMissingPicture(): Promise<void> {
  const { source, photoUri, presetId, wide, systemUri, refreshSystemWallpaper, choosePreset } = useBackgroundStore.getState();
  if (wide && isMissing(wide.uri)) useBackgroundStore.setState({ wide: null });
  if (isMissing(photoUri)) {
    useBackgroundStore.setState({ source: source === 'photo' ? 'none' : source, photoUri: null, presetId: null, unsplash: null });
    const preset = PRESET_BACKGROUNDS.find((p) => p.id === presetId);
    if (source === 'photo' && preset) await choosePreset(preset);
  }
  if (source === 'system' && isMissing(systemUri) && !(await refreshSystemWallpaper())) {
    if (useBackgroundStore.getState().source === 'system') useBackgroundStore.setState({ source: 'none', systemUri: null });
  }
}

let started = false;

/**
 * On every return to the foreground: finish a pending "use system wallpaper"
 * once access was granted, and pick up a changed system wallpaper (cheap - the
 * export is skipped when the wallpaper id hasn't changed).
 */
export function startBackgroundSync(): void {
  if (started) return;
  started = true;

  const check = async () => {
    const { source, awaitingAccess, refreshSystemWallpaper } = useBackgroundStore.getState();
    if (awaitingAccess) {
      useBackgroundStore.setState({ awaitingAccess: false });
      if (await refreshSystemWallpaper()) useBackgroundStore.setState({ source: 'system' });
    } else if (source === 'system') {
      await refreshSystemWallpaper();
    }
  };

  void dropMissingPicture();
  void check();
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void check();
  });
}
