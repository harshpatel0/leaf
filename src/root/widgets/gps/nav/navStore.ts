import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';
import type { CameraPoint } from '@/root/widgets/gps/nav/api';
import type { NavRoute } from '@/root/widgets/gps/nav/engine';
import type { Spot } from '@/root/widgets/traffic/api';

/** A drive being followed: where to, the way chosen, and the cameras on it. */
export interface ActiveNav {
  dest: Spot;
  route: NavRoute;
  cameras: CameraPoint[];
  startedAt: number;
}

interface NavState {
  /** Null when not navigating. Kept across restarts, so a drive survives the app being closed. */
  active: ActiveNav | null;
  /** Spoken guidance. */
  voice: boolean;
  /** Warn of fixed speed cameras (from OpenStreetMap); off until asked - the rules on warnings differ by place. */
  cameraWarnings: boolean;
  start: (nav: Omit<ActiveNav, 'startedAt'>) => void;
  /** A new way (a reroute): keeps the destination and when you set off. */
  swapRoute: (route: NavRoute, cameras: CameraPoint[]) => void;
  stop: () => void;
  setVoice: (voice: boolean) => void;
  setCameraWarnings: (cameraWarnings: boolean) => void;
}

export const useNavStore = create<NavState>()(
  persist(
    (set) => ({
      active: null,
      voice: true,
      cameraWarnings: false,
      start: (nav) => set({ active: { ...nav, startedAt: Date.now() } }),
      swapRoute: (route, cameras) => set((s) => (s.active ? { active: { ...s.active, route, cameras } } : s)),
      stop: () => set({ active: null }),
      setVoice: (voice) => set({ voice }),
      setCameraWarnings: (cameraWarnings) => set({ cameraWarnings }),
    }),
    {
      name: 'canopy.nav.v1',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (s) => ({ active: s.active, voice: s.voice, cameraWarnings: s.cameraWarnings }),
    },
  ),
);

/** Where you are on the way, updated with every fix (not saved). */
export interface NavLive {
  /** Metres along the route. */
  offset: number;
  metresLeft: number;
  secondsLeft: number;
  /** The manoeuvre coming up and how far off it is. */
  nextIndex: number | null;
  nextMetres: number | null;
  limitKmh: number | null;
  /** A camera ahead within warning range: metres to it. */
  cameraAhead: { metres: number; kmh: number | null } | null;
  rerouting: boolean;
  /** Why guidance stopped or couldn't reroute ("No signal"), shown quietly. */
  problem: string | null;
}

export const EMPTY_LIVE: NavLive = { offset: 0, metresLeft: 0, secondsLeft: 0, nextIndex: null, nextMetres: null, limitKmh: null, cameraAhead: null, rerouting: false, problem: null };

export const useNavLive = create<NavLive>(() => EMPTY_LIVE);

export const isNavigating = () => useNavStore.getState().active !== null;
export const useNavigating = () => useNavStore((s) => s.active !== null);
