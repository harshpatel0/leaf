import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** What you've chosen about LeafDesk itself, on this computer. Nothing of the phone's goes here: this is kept as it is, in the web view. */
export interface Prefs {
  /** What pressing a file does: puts it on the clipboard to paste elsewhere, or only saves it. */
  taking: 'copy' | 'download';
  /** Looks for your phone on a cable too, and moves over to it. */
  cable: boolean;
  /** Listens for your phone over Bluetooth when it isn't connected. */
  nearby: boolean;
  /** Bluetooth gets WiFi Direct's help with photos, files and the phone's screen, for as long as they need it. */
  direct: boolean;
  /** It's used in place of Bluetooth all the time, not just for those. */
  directAlways: boolean;
  /** What's playing here is in the Media card, here and on your phone. */
  media: boolean;
  /** Which of Root's cards is at the top: the last, which the phone shows first, or the first. */
  cardOrder: 'lastFirst' | 'firstFirst';
  /** Where pressing an app opens it. */
  opensIn: 'window' | 'screen' | 'desktop';
  /** The phone's apps have an icon of their own in the tray. */
  appsIcon: boolean;
  /** And a button in the taskbar, on Windows. */
  appsTaskbar: boolean;
  /** How big each app's own window was last, by its package. */
  appSizes: Record<string, { width: number; height: number }>;
  /** The tray's window: Leaf itself, for a touchpad or touch screen, or the list it was before, which suits a mouse. */
  trayStyle: 'leaf' | 'classic';
  /** What pulling the top of the tray's Leaf down does. */
  trayPull: 'assistant' | 'glance' | 'off';
  /** You've been told what became of the tray. */
  trayTold: boolean;
  /** How wide a full screen card is. Null: as wide as a phone. */
  paneWidth: number | null;
  /** Looks for a new LeafDesk by itself, once a day. */
  updates: boolean;
  /** The version whose What's new has been shown. */
  seenVersion: string | null;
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

export const usePrefs = create<Prefs>()(persist((): Prefs => ({ taking: 'copy', cable: true, nearby: true, direct: true, directAlways: false, media: true, cardOrder: 'lastFirst', opensIn: 'window', appsIcon: true, appsTaskbar: true, appSizes: {}, trayStyle: 'leaf', trayPull: 'assistant', trayTold: false, paneWidth: null, updates: true, seenVersion: null, toured: false, screen: { quality: 'balanced', sound: true, dark: false } }), {
  name: 'leafdesk',
  // It used to be off until you asked for it, which was kept whether you'd chosen that or not.
  version: 2,
  // Apps had no window of their own then.
  migrate: (kept, version) => ({ ...(kept as Prefs), ...(version < 1 ? { cable: true } : null), opensIn: (kept as Prefs).opensIn === 'desktop' ? 'desktop' : 'window' }),
}));

// Chosen in another of LeafDesk's windows.
window.addEventListener('storage', ({ key }) => key === usePrefs.persist.getOptions().name && void usePrefs.persist.rehydrate());
