import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';

/**
 * How Leaf asks Transperth for live train times - shared by every Commute card (Transperth limits by
 * network, not by card), and kept on the phone. Asking less often is kinder and avoids a block.
 */
export type PollMode = 'gentle' | 'normal' | 'fast';

export const POLL_MODES: Record<PollMode, { label: string; baseMs: number; perMinute: number }> = {
  gentle: { label: 'Gentle', baseMs: 90_000, perMinute: 3 },
  normal: { label: 'Normal', baseMs: 60_000, perMinute: 4 },
  fast: { label: 'Fast', baseMs: 45_000, perMinute: 6 },
};

interface PollingState {
  mode: PollMode;
  /** Check more often as a train gets close, while a card is open on Root. */
  boost: boolean;
  /** Off: no live requests at all - trains come from the timetable alone. */
  liveTrains: boolean;
  /** Rest between trains: the timetable says when the next is due, so nothing much is asked until it's near. */
  rest: boolean;
  /** Only ask Transperth about stops and stations you're within walking distance of (needs location; without it, nothing is gated). */
  nearOnly: boolean;
  /** How close counts as walking distance, metres: 1 km by default, about a 12-minute walk. */
  radiusM: number;
  setMode: (mode: PollMode) => void;
  setBoost: (boost: boolean) => void;
  setLiveTrains: (on: boolean) => void;
  setRest: (on: boolean) => void;
  setNearOnly: (on: boolean) => void;
  setRadiusM: (metres: number) => void;
}

/** The walking distances to choose from. */
export const NEAR_RADII_M = [500, 1000, 1500, 2000];

export const usePollingStore = create<PollingState>()(
  persist(
    (set) => ({
      mode: 'normal',
      boost: true,
      liveTrains: true,
      rest: true,
      nearOnly: true,
      radiusM: 1000,
      setNearOnly: (nearOnly) => set({ nearOnly }),
      setRadiusM: (radiusM) => set({ radiusM }),
      setMode: (mode) => set({ mode }),
      setBoost: (boost) => set({ boost }),
      setLiveTrains: (liveTrains) => set({ liveTrains }),
      setRest: (rest) => set({ rest }),
    }),
    { name: 'canopy.transperthPolling', storage: createJSONStorage(() => mmkvStorage) },
  ),
);

/** The normal gap between checks of one station. */
export const trainPollMs = () => POLL_MODES[usePollingStore.getState().mode].baseMs;
