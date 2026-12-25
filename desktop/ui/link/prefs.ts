import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** What you've chosen about LeafDesk itself, on this computer. Nothing of the phone's goes here: this is kept as it is, in the web view. */
export interface Prefs {
  /** What pressing a file does: puts it on the clipboard to paste elsewhere, or only saves it. */
  taking: 'copy' | 'download';
}

export const usePrefs = create<Prefs>()(persist((): Prefs => ({ taking: 'copy' }), { name: 'leafdesk' }));
