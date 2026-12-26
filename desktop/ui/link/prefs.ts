import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** What you've chosen about LeafDesk itself, on this computer. Nothing of the phone's goes here: this is kept as it is, in the web view. */
export interface Prefs {
  /** What pressing a file does: puts it on the clipboard to paste elsewhere, or only saves it. */
  taking: 'copy' | 'download';
  /** Looks for your phone on a cable too. */
  cable: boolean;
  /** Which of Root's cards is at the top: the last, which the phone shows first, or the first. */
  cardOrder: 'lastFirst' | 'firstFirst';
  /** Where pressing an app opens it. */
  opensIn: 'screen' | 'desktop';
  /** How wide a full screen card is. Null: as wide as a phone. */
  paneWidth: number | null;
  /** The tour has been seen, or skipped. */
  toured: boolean;
  screen: {
    quality: 'sharp' | 'balanced' | 'light';
    /** Its sound plays here. */
    sound: boolean;
    /** The phone's own goes dark. */
    dark: boolean;
  };
}

export const usePrefs = create<Prefs>()(persist((): Prefs => ({ taking: 'copy', cable: false, cardOrder: 'lastFirst', opensIn: 'screen', paneWidth: null, toured: false, screen: { quality: 'balanced', sound: true, dark: false } }), { name: 'leafdesk' }));

// Chosen in another of LeafDesk's windows.
window.addEventListener('storage', ({ key }) => key === usePrefs.persist.getOptions().name && void usePrefs.persist.rehydrate());
