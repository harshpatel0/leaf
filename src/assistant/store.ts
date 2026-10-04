import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { isWidgetEnabled } from '@/root/registry';
import { mmkvStorage } from '@/data/storage';

export type PullDownMode = 'off' | 'camera' | 'anywhere';

interface AssistantState {
  /** Off until asked for (the first-run setup, the update prompt, or Settings). */
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  /** A question the assistant can't resolve gets a reply from the No card (NaaS) instead of the plain explanation. Off until asked; needs the No card on. */
  naas: boolean;
  setNaas: (naas: boolean) => void;
  /** Root's search bar opens Leaf Assistant instead of the widget search (its commands - "timer 5m" - still work there). Off until asked. */
  replaceSearch: boolean;
  setReplaceSearch: (replace: boolean) => void;
  /**
   * A question about a card that isn't on Root ("is there traffic") is answered by adding that card for a few seconds,
   * reading it once it has loaded, and removing it again - its settings are kept for next time. The card goes online to
   * load, so it can be switched off.
   */
  tempCards: boolean;
  setTempCards: (on: boolean) => void;
  /**
   * Also answer from what DELETED cards kept (a saved drive, stations, stocks) - kept when a card is deleted until it's
   * erased in Settings → Card data. Off until asked: by default only the cards on Root and what the question says count.
   */
  useDeleted: boolean;
  setUseDeleted: (on: boolean) => void;
  /**
   * The optional embedding model: a small on-phone model that understands more ways of saying things. Its file is unpacked
   * from the app when this is switched on and deleted when it's switched off. Never goes online.
   */
  embedding: boolean;
  setEmbedding: (on: boolean) => void;
  /**
   * "Allow Leaf Assistant to search for stuff using DuckDuckGo": a question it can't place isn't refused but looked up, and the
   * answer comes with a warning that it isn't trained on that. Off until asked.
   */
  answerAnything: boolean;
  setAnswerAnything: (on: boolean) => void;
  /** A question asked by voice is answered out loud too. On by default (it only speaks when you spoke). */
  speakReplies: boolean;
  setSpeakReplies: (on: boolean) => void;
  /**
   * Pull a blob down to open Leaf Assistant: from the spot under the camera, or from anywhere (a pull down on a page at its top -
   * which replaces Tiles' swipe-down-to-collapse and hold-to-peek while it's on).
   */
  pullDownMode: PullDownMode;
  setPullDownMode: (mode: PullDownMode) => void;
  /** The 1.6 "supercharge Leaf Assistant" prompt (or the first-run tour that covers it) has been shown. */
  superchargeSeen: boolean;
  setSuperchargeSeen: (seen: boolean) => void;
}

export const useAssistantStore = create<AssistantState>()(
  persist(
    (set) => ({
      enabled: false,
      setEnabled: (enabled) => set({ enabled }),
      naas: false,
      setNaas: (naas) => set({ naas }),
      replaceSearch: false,
      setReplaceSearch: (replaceSearch) => set({ replaceSearch }),
      tempCards: true,
      setTempCards: (tempCards) => set({ tempCards }),
      useDeleted: false,
      setUseDeleted: (useDeleted) => set({ useDeleted }),
      embedding: false,
      setEmbedding: (embedding) => set({ embedding }),
      answerAnything: false,
      setAnswerAnything: (answerAnything) => set({ answerAnything }),
      speakReplies: true,
      setSpeakReplies: (speakReplies) => set({ speakReplies }),
      pullDownMode: 'camera',
      setPullDownMode: (pullDownMode) => set({ pullDownMode }),
      superchargeSeen: false,
      setSuperchargeSeen: (superchargeSeen) => set({ superchargeSeen }),
    }),
    {
      name: 'canopy.assistant.v1',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (s) => ({ enabled: s.enabled, naas: s.naas, replaceSearch: s.replaceSearch, tempCards: s.tempCards, useDeleted: s.useDeleted, embedding: s.embedding, answerAnything: s.answerAnything, speakReplies: s.speakReplies, pullDownMode: s.pullDownMode, superchargeSeen: s.superchargeSeen }),
    },
  ),
);

export const isAssistantOn = () => useAssistantStore.getState().enabled;

/** Whether deleted cards' saved data may be used to answer (the setting is on). */
export const assistantUsesDeleted = () => useAssistantStore.getState().enabled && useAssistantStore.getState().useDeleted;

/** Whether a question may be answered with a temporary card (the setting is on). */
export const assistantUsesTempCards = () => useAssistantStore.getState().enabled && useAssistantStore.getState().tempCards;

/** Root's bar goes to Leaf Assistant: it's on and the setting says to use it for search. */
export const assistantReplacesSearch = () => useAssistantStore.getState().enabled && useAssistantStore.getState().replaceSearch;

/** Whether an unresolved question is handed to the No card: the setting is on and the No card hasn't been switched off. */
export const naasActive = () => useAssistantStore.getState().naas && isWidgetEnabled('no');

/** The Leaf Assistant sheet: opened from the search bar, Settings and the update prompt. */
export const useAssistantSheet = create<{ open: boolean; seed: string; nonce: number; show: (seed?: string) => void; hide: () => void }>()((set) => ({
  open: false,
  seed: '',
  nonce: 0,
  show: (seed = '') => set((s) => ({ open: true, seed, nonce: s.nonce + 1 })),
  hide: () => set({ open: false }),
}));

/** Pull down from anywhere is on: it stands in for Tiles' own swipe-down gestures. */
export const pullsFromAnywhere = () => useAssistantStore.getState().enabled && useAssistantStore.getState().pullDownMode === 'anywhere';
