import { create } from 'zustand';

export interface SheetApp {
  packageName: string;
  label: string;
}

interface AppSheetState {
  /** The app whose long-press sheet is open — one sheet for every page. */
  app: SheetApp | null;
  open: (app: SheetApp) => void;
  close: () => void;
}

export const useAppSheetStore = create<AppSheetState>()((set) => ({
  app: null,
  open: (app) => set({ app }),
  close: () => set({ app: null }),
}));
