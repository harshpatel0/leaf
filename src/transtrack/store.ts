import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { useRootStore } from '@/data/rootStore';
import { persistStorage } from '@/data/storage';
import { onFeedChanged } from '@/native/transtrack';
import { readAnswer, type FeedProblem } from '@/transtrack/ask';
import type { FeedAction, JourneysAnswer } from '@/transtrack/feed';
import { fillJourneys, type SentJourneys } from '@/transtrack/fill';

interface TransTrackState {
  /** Your journeys as TransTrack last told them. Kept when it stops answering, and over a restart, so the card never starts empty. */
  answer: JourneysAnswer | null;
  /** When that was. */
  readAt: number;
  /** Why the last read gave nothing; null when it worked. Not persisted. */
  problem: FeedProblem | null;
}

export const useTransTrackStore = create<TransTrackState>()(
  persist((): TransTrackState => ({ answer: null, readAt: 0, problem: null }), {
    name: 'canopy.transtrack.v1',
    version: 1,
    storage: persistStorage(),
    partialize: ({ answer, readAt }) => ({ answer, readAt }) as TransTrackState,
    // Saved by an older Leaf, the answer lacks the fields added since.
    merge: (saved, current) => {
      const { answer, readAt } = (saved ?? {}) as Partial<TransTrackState>;
      return { ...current, answer: answer ? fillJourneys(answer) : null, readAt: readAt ?? 0 };
    },
  }),
);

let reading = false;
let again = false;

/** Reads your journeys. TransTrack decides whether that means asking Transperth; it answers at once with what it has. */
export async function refreshTransTrack(): Promise<void> {
  if (reading) {
    again = true;
    return;
  }
  reading = true;
  try {
    do {
      again = false;
      const { answer, problem } = await readAnswer<SentJourneys>('journeys');
      if (answer) useTransTrackStore.setState({ answer: fillJourneys(answer), readAt: Date.now(), problem: null });
      // Sharing switched off, or the app gone: what it said before goes too.
      else if (problem === 'off' || problem === 'missing') useTransTrackStore.setState({ answer: null, readAt: 0, problem });
      else useTransTrackStore.setState({ problem });
    } while (again);
  } finally {
    reading = false;
  }
}

/** While something shows it. TransTrack also says when it changes; this is what lets it know Leaf still wants fresh times. */
const READ_EVERY_MS = 20_000;
/** Several changes at once are one read. */
const SETTLE_MS = 200;

let watchers = 0;
let stopWatching: (() => void) | null = null;

function startWatching(): () => void {
  let soon: ReturnType<typeof setTimeout> | null = null;
  const unlisten = onFeedChanged(() => {
    soon ??= setTimeout(() => {
      soon = null;
      void refreshTransTrack();
    }, SETTLE_MS);
  });
  const timer = setInterval(() => void refreshTransTrack(), READ_EVERY_MS);
  void refreshTransTrack();
  return () => {
    unlisten();
    clearInterval(timer);
    if (soon) clearTimeout(soon);
  };
}

/** Keeps your journeys current while `active`; everything showing them shares one watch. */
export function useTransTrackWatch(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    watchers += 1;
    stopWatching ??= startWatching();
    return () => {
      watchers -= 1;
      if (watchers > 0) return;
      stopWatching?.();
      stopWatching = null;
    };
  }, [active]);
}

/** Whether Leaf shows TransTrack's rides and alerts by themselves: once its card is on Root, and not switched off or put to sleep. */
export const useTransTrackOn = (): boolean => useRootStore(transTrackOn);

export const transTrackOn = (s: Pick<ReturnType<typeof useRootStore.getState>, 'disabledWidgets' | 'cards'>): boolean =>
  !s.disabledWidgets.includes('transtrack') && s.cards.some((c) => c.type === 'transtrack' && !c.deactivated);

/** Whether TransTrack takes an action (an older one takes none): its button is left out otherwise. */
export const useCanAct = (action: FeedAction): boolean => useTransTrackStore((s) => s.answer?.actions.includes(action) ?? false);
