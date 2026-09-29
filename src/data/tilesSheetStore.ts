import { create } from 'zustand';

/**
 * Which Tiles sheet is open. Lives in a store (not component state) because the
 * sheets are opened from several places — Leaf's "New drawer", a drawer row's
 * long-press, the "+" tile — but rendered once, by TilesSheets.
 */
interface TilesSheetState {
  /** `{ drawerId: null }` = creating a new drawer. */
  editor: { drawerId: string | null } | null;
  /** Drawer whose apps are being picked. */
  pickerDrawerId: string | null;

  openEditor: (drawerId: string | null) => void;
  openPicker: (drawerId: string) => void;
  closeEditor: () => void;
  closePicker: () => void;
}

export const useTilesSheetStore = create<TilesSheetState>()((set) => ({
  editor: null,
  pickerDrawerId: null,

  openEditor: (drawerId) => set({ editor: { drawerId }, pickerDrawerId: null }),
  openPicker: (drawerId) => set({ pickerDrawerId: drawerId, editor: null }),
  closeEditor: () => set({ editor: null }),
  closePicker: () => set({ pickerDrawerId: null }),
}));
