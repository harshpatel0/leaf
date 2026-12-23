import { createMMKV } from 'react-native-mmkv';
import type { StateStorage } from 'zustand/middleware';

/**
 * Single MMKV instance for the whole app. Nothing outside this file should
 * construct an `MMKV` instance or import this singleton directly - stores
 * get persistence through `mmkvStorage` + zustand's `persist` middleware.
 */
const mmkv = createMMKV({ id: 'canopy-store' });

// v1 of the installed-apps store persisted every icon as base64 - multiple MB
// parsed on the JS thread at launch. v2 keeps icons on disk; drop the old blob.
mmkv.remove('canopy.installedApps');

/** zustand `persist` StateStorage adapter backed by the shared MMKV instance. */
export const mmkvStorage: StateStorage = {
  getItem: (name) => mmkv.getString(name) ?? null,
  setItem: (name, value) => mmkv.set(name, value),
  removeItem: (name) => mmkv.remove(name),
};

/** Persisted stores that are rebuilt from the device itself, so a backup leaves them out. */
const NOT_BACKED_UP = new Set(['canopy.installedApps.v2', 'canopy.shortcutRefs', 'canopy.songCache.v1', 'canopy.commuteDelays.v1', 'canopy.trainGate.v1', 'canopy.connectionLog.v1', 'canopy.transtrack.v1']);

/** Every saved setting, card and layout as `name → JSON`, for a backup file. */
export function exportStorage(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of mmkv.getAllKeys()) {
    if (!key.startsWith('canopy.') || NOT_BACKED_UP.has(key)) continue;
    const value = mmkv.getString(key);
    if (value != null) out[key] = value;
  }
  return out;
}

/** Writes a backup's entries over what's saved. Returns how many were restored. */
export function importStorage(entries: Record<string, unknown>): number {
  let count = 0;
  for (const [key, value] of Object.entries(entries)) {
    if (!key.startsWith('canopy.') || NOT_BACKED_UP.has(key) || typeof value !== 'string') continue;
    mmkv.set(key, value);
    count += 1;
  }
  return count;
}
