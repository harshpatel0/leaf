import { useEffect, useRef } from 'react';

import { PageId } from '@/consts/pages';
import { useUiStore } from '@/data/uiStore';
import { useAppActive } from '@/hooks/useAppActive';

interface Options {
  /** Extra condition (for example, there is something to fetch). */
  enabled?: boolean;
  /** Also poll when the card is open full screen, not only while Root is settled. */
  fullscreen: boolean;
  intervalMs: number;
  /** A beat before the first fetch, so the cards' first fetches don't all fire in the settle frame. */
  settleMs: number;
  /** When the data was last fetched; a recent one skips the first fetch. */
  checkedAt: number | undefined;
  /** Refetches. `cancelled()` turns true once polling has stopped, so a late answer can be dropped. */
  refresh: (cancelled: () => boolean) => Promise<void>;
  /** Changing this restarts polling (the league, the symbols, ...). */
  resetKey: string;
}

/** Polls `refresh` only while the app is in front and Root (or the full-screen card) is showing. */
export function usePolledRefresh({ enabled = true, fullscreen, intervalMs, settleMs, checkedAt, refresh, resetKey }: Options) {
  const onRoot = useUiStore((state) => state.settledPage === PageId.Root);
  const appActive = useAppActive();
  const latest = useRef({ refresh, checkedAt });
  useEffect(() => {
    latest.current = { refresh, checkedAt };
  });

  useEffect(() => {
    if (!(appActive && (onRoot || fullscreen)) || !enabled) return;
    let cancelled = false;
    const run = () => void latest.current.refresh(() => cancelled);
    const at = latest.current.checkedAt;
    const fresh = at && Date.now() - at < intervalMs;
    const first = fresh ? null : setTimeout(run, settleMs);
    // Full screen, the card on Root is still mounted and polling too: data the other copy fetched within half an interval will do.
    const id = setInterval(() => {
      const age = Date.now() - (latest.current.checkedAt ?? 0);
      if (age < 0 || age >= intervalMs / 2) run();
    }, intervalMs);
    return () => {
      cancelled = true;
      if (first) clearTimeout(first);
      clearInterval(id);
    };
  }, [resetKey, intervalMs, settleMs, enabled, appActive, onRoot, fullscreen]);
}
