import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';

/** What you've changed about one app: its name and / or its icon (a square picture kept in Leaf's own files). */
export interface AppOverride {
  label?: string;
  iconUri?: string;
}

interface AppOverridesState {
  /** By package name. An app with nothing changed has no entry. */
  overrides: Record<string, AppOverride>;
  setLabel: (packageName: string, label: string | null) => void;
  /** Pick a picture from the gallery, cropped square. Resolves false when cancelled. */
  pickIcon: (packageName: string) => Promise<boolean>;
  /** Use an existing picture (say, an icon pack's icon for this app) - copied so it outlasts the pack's cache. */
  setIconFromFile: (packageName: string, sourceUri: string) => void;
  clearIcon: (packageName: string) => void;
}

/** Sets or removes one field, dropping the whole entry once nothing is left. */
function withField(
  overrides: Record<string, AppOverride>,
  packageName: string,
  field: keyof AppOverride,
  value: string | null,
): Record<string, AppOverride> {
  const next = { ...overrides };
  const entry = { ...next[packageName] };
  if (value) entry[field] = value;
  else delete entry[field];
  if (Object.keys(entry).length === 0) delete next[packageName];
  else next[packageName] = entry;
  return next;
}

function deleteQuietly(uri: string | undefined) {
  if (!uri) return;
  try {
    new File(uri).delete();
  } catch {
    // Already gone - nothing to clean up.
  }
}

export const useAppOverridesStore = create<AppOverridesState>()(
  persist(
    (set, get) => ({
      overrides: {},

      setLabel: (packageName, label) => {
        const trimmed = label?.trim() ?? '';
        set((state) => ({ overrides: withField(state.overrides, packageName, 'label', trimmed || null) }));
      },

      pickIcon: async (packageName) => {
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.9,
        });
        if (result.canceled || !result.assets[0]) return false;
        get().setIconFromFile(packageName, result.assets[0].uri);
        return true;
      },

      setIconFromFile: (packageName, sourceUri) => {
        const target = new File(Paths.document, `leaf-icon-${packageName}-${Date.now()}.png`);
        new File(sourceUri).copySync(target);
        deleteQuietly(get().overrides[packageName]?.iconUri);
        set((state) => ({ overrides: withField(state.overrides, packageName, 'iconUri', target.uri) }));
      },

      clearIcon: (packageName) => {
        deleteQuietly(get().overrides[packageName]?.iconUri);
        set((state) => ({ overrides: withField(state.overrides, packageName, 'iconUri', null) }));
      },
    }),
    {
      name: 'canopy.appOverrides',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (state) => ({ overrides: state.overrides }),
    },
  ),
);

// A backup restored on another phone (or after clearing Leaf's data) names pictures that aren't here: those apps get their own icon back.
for (const [packageName, { iconUri }] of Object.entries(useAppOverridesStore.getState().overrides)) {
  try {
    if (iconUri && !new File(iconUri).exists) useAppOverridesStore.getState().clearIcon(packageName);
  } catch {
    // Can't tell: leave it.
  }
}
