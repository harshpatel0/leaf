import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';

const POOL_MAX = 60;

/** A fresh no is asked for on every this-many-th turn-down; the ones between come from the cache. */
export const FRESH_EVERY = 3;

interface NoCacheState {
  /** Every no that has come back from No-as-a-Service (newest first), so most turn-downs need no request at all. */
  pool: string[];
  /** The no Leaf Assistant showed last, so the same one isn't shown twice running. */
  last: string | null;
  /** Turn-downs Leaf Assistant has given from the cache since it last asked for a fresh one. */
  cachedRun: number;
  add: (reason: string) => void;
}

export const useNoCache = create<NoCacheState>()(
  persist(
    (set) => ({
      pool: [],
      last: null,
      cachedRun: 0,
      add: (reason) => set((s) => ({ pool: [reason, ...s.pool.filter((r) => r !== reason)].slice(0, POOL_MAX) })),
    }),
    { name: 'canopy.no-cache', storage: createJSONStorage(() => mmkvStorage), partialize: (s) => ({ pool: s.pool, last: s.last, cachedRun: s.cachedRun }) },
  ),
);

/**
 * A no for Leaf Assistant to turn a question down with: from the cache first. A fresh one is asked for only on every third
 * turn-down, or when the cache has no no other than the one just shown. `fetchFresh` is what asks (and adds it to the cache);
 * if it fails, a cached no does instead, and only an empty cache lets the failure through.
 */
export async function nextNo(fetchFresh: () => Promise<string>): Promise<{ reason: string; fresh: boolean }> {
  const state = useNoCache.getState();
  const others = state.pool.filter((r) => r !== state.last);
  const due = others.length === 0 || state.cachedRun + 1 >= FRESH_EVERY;
  if (due) {
    try {
      const reason = await fetchFresh();
      useNoCache.setState({ last: reason, cachedRun: 0 });
      return { reason, fresh: true };
    } catch (error) {
      if (others.length === 0 && state.pool.length === 0) throw error;
    }
  }
  const from = others.length > 0 ? others : useNoCache.getState().pool;
  const reason = from[Math.floor(Math.random() * from.length)];
  useNoCache.setState({ last: reason, cachedRun: useNoCache.getState().cachedRun + 1 });
  return { reason, fresh: false };
}
