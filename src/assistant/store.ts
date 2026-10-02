import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { isWidgetEnabled } from '@/root/registry';
import { mmkvStorage } from '@/data/storage';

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
    }),
    {
      name: 'canopy.assistant.v1',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (s) => ({ enabled: s.enabled, naas: s.naas, replaceSearch: s.replaceSearch }),
    },
  ),
);

export const isAssistantOn = () => useAssistantStore.getState().enabled;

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
