import { router } from 'expo-router';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';
import { setWellbeingLimits, takePendingBlock } from '@/native/apps';

export type LimitMode = 'strict' | 'gentle';

export interface AppLimit {
  mode: LimitMode;
  /** Minutes of use per day before the limit bites. 0 = always. */
  minutes: number;
  /** Gentle: how long the app waits behind the countdown, every time it opens. */
  waitSeconds: number;
  /** Strict: how long the app opens for once the limit is used (2 to 10 minutes), once every 30. */
  windowMinutes: number;
}

export const DEFAULT_LIMIT: AppLimit = { mode: 'gentle', minutes: 30, waitSeconds: 15, windowMinutes: 2 };

/** Strict mode, once the day's limit is used: it opens for the chosen window, once this often. */
export const STRICT_WINDOW_CHOICES = [2, 3, 4, 5, 6, 7, 8, 9, 10];
export const STRICT_GAP_MINUTES = 30;

interface WellbeingState {
  /** Master switch: off leaves every limit saved but not enforced. */
  enabled: boolean;
  limits: Record<string, AppLimit>;
  setEnabled: (enabled: boolean) => void;
  setLimit: (packageName: string, limit: AppLimit) => void;
  removeLimit: (packageName: string) => void;
}

export const useWellbeingStore = create<WellbeingState>()(
  persist(
    (set) => ({
      enabled: true,
      limits: {},
      setEnabled: (enabled) => set({ enabled }),
      setLimit: (packageName, limit) => set((state) => ({ limits: { ...state.limits, [packageName]: limit } })),
      removeLimit: (packageName) =>
        set((state) => {
          const { [packageName]: _gone, ...rest } = state.limits;
          return { limits: rest };
        }),
    }),
    {
      name: 'canopy.wellbeing.v1',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (state) => ({ enabled: state.enabled, limits: state.limits }),
    },
  ),
);

function push(): void {
  const { enabled, limits } = useWellbeingStore.getState();
  setWellbeingLimits(enabled ? JSON.stringify(limits) : '{}');
}

/** How many blocked screens are up (kept by the screen itself). */
export const blockedScreens = { up: 0 };

function showBlock(packageName: string): void {
  const screen = { pathname: '/blocked', params: { pkg: packageName } } as const;
  // Usually the limiter's own link has just opened it: take that one's place, not a second on top. A fresh one, because
  // the link reuses a screen left up from an earlier block, whose wait is already over.
  if (blockedScreens.up > 0) router.replace(screen);
  else router.push(screen);
}

/**
 * Keeps the native limiter holding the current limits, and shows the blocked screen when Android held
 * back the limiter's own launch of it (picked up as Leaf comes to the front). Returns a stop function.
 */
export function startWellbeingSync(): () => void {
  push();
  const unsub = useWellbeingStore.subscribe((state, prev) => {
    if (state.enabled !== prev.enabled || state.limits !== prev.limits) push();
  });
  const check = () => {
    const pkg = takePendingBlock();
    if (pkg) showBlock(pkg);
  };
  check();
  const sub = AppState.addEventListener('change', (state) => {
    if (state === 'active') check();
  });
  return () => {
    unsub();
    sub.remove();
  };
}
