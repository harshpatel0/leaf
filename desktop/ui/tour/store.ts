import { create } from 'zustand';

import { usePrefs } from '../link/prefs';

/** Opened again from LeafDesk's settings. The first time, it's there by itself (Main.tsx). */
export const useTour = create<{ open: boolean }>()(() => ({ open: false }));

export function endTour(): void {
  usePrefs.setState({ toured: true });
  useTour.setState({ open: false });
}
