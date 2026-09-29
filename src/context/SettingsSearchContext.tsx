import { createContext, useContext } from 'react';
import { create } from 'zustand';

/** What's typed into the bottom bar while Settings is open. Cleared on leaving Settings. */
export const useSettingsSearchStore = create<{ query: string; setQuery: (query: string) => void }>((set) => ({
  query: '',
  setQuery: (query) => set({ query }),
}));

/**
 * Provided only by the Settings screen, so rows elsewhere never filter. Rows
 * whose label/description don't contain the query render nothing; section
 * headers hide entirely while a query is active.
 */
export const SettingsSearchContext = createContext<string | null>(null);

export function useSettingsSearchQuery(): string | null {
  return useContext(SettingsSearchContext);
}
