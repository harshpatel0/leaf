import { create } from 'zustand';

export interface SheetApp {
  packageName: string;
  label: string;
  /** Set when the sheet is for one of the app's shortcuts made a tile (not the app itself). */
  shortcut?: { shortcutId: string; iconUri: string | null };
}

interface AppSheetState {
  /** The app whose long-press sheet is open - one sheet for every page. */
  app: SheetApp | null;
  open: (app: SheetApp) => void;
  close: () => void;
}

export const useAppSheetStore = create<AppSheetState>()((set) => ({
  app: null,
  open: (app) => set({ app }),
  close: () => set({ app: null }),
}));
