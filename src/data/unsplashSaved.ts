import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';
import type { UnsplashPhoto } from '@/data/unsplash';

interface SavedState {
  /** Hearted Unsplash photos, newest first. Just their details (credit and links) - the picture itself loads from Unsplash. */
  photos: UnsplashPhoto[];
  toggle: (photo: UnsplashPhoto) => void;
}

export const useUnsplashSaved = create<SavedState>()(
  persist(
    (set) => ({
      photos: [],
      toggle: (photo) =>
        set((s) => ({ photos: s.photos.some((p) => p.id === photo.id) ? s.photos.filter((p) => p.id !== photo.id) : [photo, ...s.photos] })),
    }),
    { name: 'canopy.unsplash.saved', storage: createJSONStorage(() => mmkvStorage) },
  ),
);
