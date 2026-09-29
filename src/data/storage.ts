import { createMMKV } from 'react-native-mmkv';
import type { StateStorage } from 'zustand/middleware';

/**
 * Single MMKV instance for the whole app. Nothing outside this file should
 * construct an `MMKV` instance or import this singleton directly — stores
 * get persistence through `mmkvStorage` + zustand's `persist` middleware.
 */
const mmkv = createMMKV({ id: 'canopy-store' });

// v1 of the installed-apps store persisted every icon as base64 — multiple MB
// parsed on the JS thread at launch. v2 keeps icons on disk; drop the old blob.
mmkv.remove('canopy.installedApps');

/** zustand `persist` StateStorage adapter backed by the shared MMKV instance. */
export const mmkvStorage: StateStorage = {
  getItem: (name) => mmkv.getString(name) ?? null,
  setItem: (name, value) => mmkv.set(name, value),
  removeItem: (name) => mmkv.remove(name),
};
