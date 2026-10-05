import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';

const POOL_MAX = 200;

/** The chance of asking the server for a fresh no never drops below this. */
export const FRESH_FLOOR = 0.05;
/** With this many nos cached, the chance has reached the floor. */
const FLOOR_AT = 100;

/**
 * The chance that the next turn-down asks the server for a new no. A new Leaf has none cached, so it asks every time (100%); every
 * no that comes back makes the next ask less likely, down to the floor of 5% - the server is never asked for what's already on hand.
 */
export function freshChance(cached: number): number {
  return Math.max(FRESH_FLOOR, 1 - cached / FLOOR_AT);
}

interface NoCacheState {
  /** Every no that has come back from No-as-a-Service (newest first), so most turn-downs need no request at all. */
  pool: string[];
  /** The no Leaf Assistant showed last, so the same one isn't shown twice running. */
  last: string | null;
  add: (reason: string) => void;
}

export const useNoCache = create<NoCacheState>()(
  persist(
    (set) => ({
      pool: [],
      last: null,
      add: (reason) => set((s) => ({ pool: [reason, ...s.pool.filter((r) => r !== reason)].slice(0, POOL_MAX) })),
    }),
    { name: 'canopy.no-cache', storage: createJSONStorage(() => mmkvStorage), partialize: (s) => ({ pool: s.pool, last: s.last }) },
  ),
);

/**
 * A no for Leaf Assistant to turn a question down with: from the cache, unless the dice say to ask for a new one (see `freshChance`)
 * or the cache has no no other than the one just shown. `fetchFresh` is what asks (and adds it to the cache); if it fails, a cached
 * no does instead, and only an empty cache lets the failure through.
 */
export async function nextNo(fetchFresh: () => Promise<string>): Promise<{ reason: string; fresh: boolean }> {
  const state = useNoCache.getState();
  const others = state.pool.filter((r) => r !== state.last);
  const due = others.length === 0 || Math.random() < freshChance(state.pool.length);
  if (due) {
    try {
      const reason = await fetchFresh();
      useNoCache.setState({ last: reason });
      return { reason, fresh: true };
    } catch (error) {
      if (others.length === 0 && state.pool.length === 0) throw error;
    }
  }
  const from = others.length > 0 ? others : useNoCache.getState().pool;
  const reason = from[Math.floor(Math.random() * from.length)];
  useNoCache.setState({ last: reason });
  return { reason, fresh: false };
}
