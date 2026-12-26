import { createMMKV } from 'react-native-mmkv';
import { createJSONStorage, type PersistStorage, type StateStorage, type StorageValue } from 'zustand/middleware';

/**
 * Single MMKV instance for the whole app. Nothing outside this file should
 * construct an `MMKV` instance or import this singleton directly - stores
 * get persistence through `persistStorage()` + zustand's `persist` middleware.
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

/** The same version and, field by field, the very same values (stores replace what they change, never edit it in place). */
function unchanged<S>(a: StorageValue<S>, b: StorageValue<S>): boolean {
  if (a.version !== b.version) return false;
  const before = a.state as Record<string, unknown>;
  const after = b.state as Record<string, unknown>;
  const keys = Object.keys(after);
  return keys.length === Object.keys(before).length && keys.every((key) => Object.is(before[key], after[key]));
}

/**
 * The `storage` for a persisted store. zustand saves on every `set`, whatever it changed: a page swipe, which only moves
 * unsaved fields, wrote all of the settings out three times mid-slide. This writes only when something saved did change.
 */
export function persistStorage<S>(): PersistStorage<S> {
  const json = createJSONStorage<S>(() => mmkvStorage) as PersistStorage<S>;
  let last: StorageValue<S> | null = null;
  return {
    getItem: (name) => {
      last = null;
      return json.getItem(name);
    },
    setItem: (name, value) => {
      if (last && unchanged(last, value)) return;
      json.setItem(name, value);
      last = value;
    },
    removeItem: (name) => {
      last = null;
      json.removeItem(name);
    },
  };
}

/** Persisted stores that are rebuilt from the device itself, so a backup leaves them out. */
const NOT_BACKED_UP = new Set(['canopy.installedApps.v2', 'canopy.songCache.v1', 'canopy.connectionLog.v1', 'canopy.transtrack.v1', 'canopy.updates.v1']);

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

/** Writes a backup's entries over what's saved (a store the backup doesn't have, as an older one may not, is kept). Returns how many were restored. */
export function importStorage(entries: Record<string, unknown>): number {
  let count = 0;
  for (const [key, value] of Object.entries(entries)) {
    if (!key.startsWith('canopy.') || NOT_BACKED_UP.has(key) || typeof value !== 'string') continue;
    mmkv.set(key, value);
    count += 1;
  }
  return count;
}
