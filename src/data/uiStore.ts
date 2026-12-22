import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';
import { DEFAULT_PAGE, PageId } from '@/consts/pages';
import type { FontFamilyId } from '@/consts/fonts';
import type { AccentTone, SurfaceStyle, ThemeId } from '@/consts/colors';
import { LOOKS } from '@/interface/looks';
import type { InterfaceId, SavedLook } from '@/interface/types';

export type IconSource = 'system' | 'lineart' | 'iconpack';

/** Where drawers sit on Tiles: vertical band × horizontal alignment. */
export type DrawerVertical = 'top' | 'middle' | 'bottom';
export type DrawerHorizontal = 'left' | 'center' | 'right';
export type Theme = ThemeId;

export type FolderOpenStyle = 'inline' | 'bubbles' | 'full';

interface UiState {
  currentPage: PageId;
  /**
   * The page the pager last came to rest on. `currentPage` changes the moment a
   * swipe is let go; work that starts or stops with a page (polling, clocks,
   * marquees) follows this instead, so it never lands mid-slide. Not persisted.
   */
  settledPage: PageId;
  /**
   * The page nearest the screen's middle: flips as a swipe passes halfway, not when it lands.
   * What the search bar acts on. Not persisted.
   */
  nearPage: PageId;
  isSearching: boolean;
  blurEnabled: boolean;
  /** Whether Canopy is currently set as the device's default launcher. Device state - never persisted. */
  isHomeApp: boolean;
  iconSource: IconSource;
  /** The whole interface style: Ratio, Metro. The four settings below are the active one's; the others' wait in `savedLooks`. */
  interfaceId: InterfaceId;
  savedLooks: Partial<Record<InterfaceId, SavedLook>>;
  fontFamily: FontFamilyId;
  theme: Theme;
  /** Hex accent color - Ratio lime by default. */
  accent: string;
  /** The Accent theme: the accent darkened (a dark theme) or lightened (a light one). */
  accentTone: AccentTone;
  /** How tiles and cards are drawn - Classic or Glass in Ratio, Wallpaper or Cutouts in Metro. */
  surfaceStyle: SurfaceStyle;
  /** Global haptic strength, 0 (off) to 1. Subtle by default. */
  hapticStrength: number;
  /** Whether cards pinned to Tiles also stay in the Root feed. */
  showPinnedInRoot: boolean;
  /** Live notifications and what's playing show at the top of Tiles automatically. */
  autoPinLive: boolean;
  /** Apps whose notifications / media never appear on the Live card. */
  liveHiddenPackages: string[];
  /** Notifications with a progress bar count as live (even when not ongoing); hiding an app still hides them. */
  progressAsLive: boolean;
  /** Live notifications show in At a Glance (full cards) instead of Root and the pinned strip. */
  liveInGlance: boolean;
  /** What is playing shows in At a Glance (tap for the player, hold for the Media card in Root). */
  mediaInGlance: boolean;
  glanceMedia: GlanceMediaSettings;
  /** Off: Tiles shows only pinned tiles and pinned cards - no drawers. */
  useDrawers: boolean;
  /** A double tap on a blank spot of a home page locks the screen (needs accessibility access). */
  doubleTapLock: boolean;
  /** Shelf folders open as floating bubbles above the folder. Off (default): its tiles open inline beside it. */
  /** How a pinned folder opens: its tiles beside it, as bubbles above it, or filling the pinned area (One UI). */
  folderOpen: FolderOpenStyle;
  /** Android widgets that use Material You colours are recoloured to Leaf's theme (Android 14+). */
  widgetsMatchTheme: boolean;
  drawerVertical: DrawerVertical;
  drawerHorizontal: DrawerHorizontal;
  /** Pinned tiles wait below the screen until a gentle swipe up on Tiles. */
  hidePinnedTiles: boolean;
  /** Fake notifications for recording clips (Settings -> About). Not saved: a restart turns it off. */
  demoMode: boolean;
  /** The pull-out pinned tiles stay as they were left (up or tucked) across pages and apps. Off: they tuck themselves away. */
  rememberPullOut: boolean;
  /** The pinned strip (live items + pinned cards) also sits at the top of Root. */
  pinnedStripOnRoot: boolean;
  /** Search finds hidden apps too (they stay out of Tiles and the Drawer). */
  searchHiddenApps: boolean;
  /** Running cards (timer, stopwatch, flight, live game) show as ongoing notifications. */
  ownLiveUpdates: boolean;
  /** TransTrack's stop alert: two quiet beeps shortly before your stop, on headphones only. Off unless turned on. */
  stopBeeps: boolean;
  /** Search finds shortcuts of hidden apps ("new incognito tab") without the apps themselves. */
  searchHiddenShortcuts: boolean;
  /** Coming home: Leaf's own close (the app shrinking into its tile) on top of Android's. Off: just a landing bounce. */
  closeAnimation: boolean;
  /** Pinned cards as slimmer strips: shorter, smaller text, one line. */
  slimPinned: boolean;
  /** The cards menu at the bottom of Root lists cards as their pinned strips (live info) instead of plain names. */
  jumpPinnedLook: boolean;
  /** Root cards with less padding and a smaller title. */
  compactCards: boolean;
  /** Cheekier lines (that poke at you a little) in the empty Messages pane. */
  cheekyEmpty: boolean;
  /** A slim message card at the top of Tiles. */
  messageStrip: boolean;
  /** At a Glance sources switched off (ids from src/glance/sources.ts); everything else is on. */
  glanceOff: string[];
  /** Read verification codes from incoming texts (Android hides them from notifications). Needs the SMS permission; off by default. */
  smsCodes: boolean;
  /** Apps whose notifications are forwarded to At a Glance (the Apps source). */
  glanceApps: string[];
  /** Cards that poll a source switch themselves off after this many idle minutes; 0 = never. */
  pauseIdleMinutes: number;
  /** Time of day (minutes after midnight) the idle-paused cards switch back on; -1 = no schedule. */
  wakeAtMinutes: number;
  /** Settings → Advanced → Connection log: note every request Leaf makes, for debugging. */
  connectionLog: boolean;
  /** Most requests the log keeps (the oldest go first), so it can't grow without end. */
  connectionLogMax: number;
  /** Turn the log off by itself this long after switching it on (ms); 0 = never. */
  connectionLogAutoOffMs: number;
  /** When it will switch itself off (epoch ms); null when it won't. */
  connectionLogOffAt: number | null;
  /** The kinds of card that go to sleep when idle (only ones that poll a source or use location can); the rest never do. */
  sleepTypes: string[];
  /** Finished the first-run setup (onboarding). */
  onboarded: boolean;
  /** The version whose What's new has been offered - a different one on start means Leaf was updated. */
  lastSeenVersion: string | null;
  /** The "explore settings" prompt after the 1.5 update has been shown (or the setup was done on this version). */
  settingsTourSeen: boolean;
  /** Setup just finished: offer to make Leaf the home app once, on arriving home. */
  homePromptPending: boolean;

  setCurrentPage: (page: PageId) => void;
  setSettledPage: (page: PageId) => void;
  setNearPage: (page: PageId) => void;
  setIsSearching: (isSearching: boolean) => void;
  setBlurEnabled: (enabled: boolean) => void;
  setIsHomeApp: (isHomeApp: boolean) => void;
  setIconSource: (source: IconSource) => void;
  /** Switches interface style, putting this one's theme, accent, font and surfaces away and bringing the other's back. */
  setInterface: (interfaceId: InterfaceId) => void;
  setFontFamily: (fontFamily: FontFamilyId) => void;
  setTheme: (theme: Theme) => void;
  setAccent: (accent: string) => void;
  setAccentTone: (accentTone: AccentTone) => void;
  setSurfaceStyle: (surfaceStyle: SurfaceStyle) => void;
  setHapticStrength: (hapticStrength: number) => void;
  setShowPinnedInRoot: (showPinnedInRoot: boolean) => void;
  setAutoPinLive: (autoPinLive: boolean) => void;
  setUseDrawers: (useDrawers: boolean) => void;
  setDoubleTapLock: (doubleTapLock: boolean) => void;
  setProgressAsLive: (progressAsLive: boolean) => void;
  setLiveInGlance: (liveInGlance: boolean) => void;
  setMediaInGlance: (mediaInGlance: boolean) => void;
  setGlanceMedia: (patch: Partial<GlanceMediaSettings>) => void;
  hideFromLive: (packageName: string) => void;
  unhideFromLive: (packageName: string) => void;
  setFolderOpen: (folderOpen: FolderOpenStyle) => void;
  setWidgetsMatchTheme: (widgetsMatchTheme: boolean) => void;
  setDrawerPosition: (vertical: DrawerVertical, horizontal: DrawerHorizontal) => void;
  setHidePinnedTiles: (hidePinnedTiles: boolean) => void;
  setDemoMode: (demoMode: boolean) => void;
  setRememberPullOut: (rememberPullOut: boolean) => void;
  setOnboarded: (onboarded: boolean) => void;
  setSettingsTourSeen: (seen: boolean) => void;
  setLastSeenVersion: (version: string) => void;
  setHomePromptPending: (homePromptPending: boolean) => void;
  setPinnedStripOnRoot: (pinnedStripOnRoot: boolean) => void;
  setSearchHiddenApps: (searchHiddenApps: boolean) => void;
  setOwnLiveUpdates: (ownLiveUpdates: boolean) => void;
  setStopBeeps: (stopBeeps: boolean) => void;
  setSearchHiddenShortcuts: (searchHiddenShortcuts: boolean) => void;
  setCloseAnimation: (closeAnimation: boolean) => void;
  setSlimPinned: (slimPinned: boolean) => void;
  setJumpPinnedLook: (jumpPinnedLook: boolean) => void;
  setCompactCards: (compactCards: boolean) => void;
  setCheekyEmpty: (cheekyEmpty: boolean) => void;
  setMessageStrip: (messageStrip: boolean) => void;
  toggleGlance: (id: string) => void;
  setSmsCodes: (on: boolean) => void;
  toggleGlanceApp: (packageName: string) => void;
  setPauseIdleMinutes: (pauseIdleMinutes: number) => void;
  setWakeAtMinutes: (wakeAtMinutes: number) => void;
  setSleeps: (type: string, sleeps: boolean) => void;
  setConnectionLog: (connectionLog: boolean) => void;
  setConnectionLogMax: (connectionLogMax: number) => void;
  setConnectionLogAutoOff: (ms: number) => void;
}

/** How the Now playing card in At a Glance is set up (its cog). */
export interface GlanceMediaSettings {
  /** Album art behind the card; none means as the Media card in Root has it. */
  backdrop: boolean | null;
  /** The app's Like, Shuffle and Repeat buttons under the seek bar. */
  extraButtons: boolean;
  /** Look songs up on LRCLIB when they play and keep the lyrics on the phone (else only lyrics already there, or the Media card's own auto-fetch). */
  fetchLyrics: boolean;
  /** Apps (package names) that never trigger a lyrics lookup from here. */
  lyricsBlocked: string[];
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      currentPage: DEFAULT_PAGE,
      settledPage: DEFAULT_PAGE,
      nearPage: DEFAULT_PAGE,
      isSearching: false,
      blurEnabled: true,
      isHomeApp: false,
      iconSource: 'system',
      interfaceId: 'ratio',
      savedLooks: {},
      ...LOOKS.ratio.defaults,
      hapticStrength: 0.4,
      showPinnedInRoot: true,
      autoPinLive: true,
      liveHiddenPackages: [],
      progressAsLive: false,
      liveInGlance: false,
      mediaInGlance: false,
      glanceMedia: { backdrop: null, extraButtons: false, fetchLyrics: false, lyricsBlocked: [] },
      useDrawers: true,
      doubleTapLock: false,
      folderOpen: 'full',
      widgetsMatchTheme: true,
      drawerVertical: 'bottom',
      drawerHorizontal: 'left',
      hidePinnedTiles: true,
      demoMode: false,
      rememberPullOut: false,
      onboarded: false,
      lastSeenVersion: null,
      settingsTourSeen: false,
      homePromptPending: false,
      pinnedStripOnRoot: true,
      searchHiddenApps: false,
      ownLiveUpdates: true,
      stopBeeps: false,
      searchHiddenShortcuts: false,
      // Off by default: with gesture navigation Android always plays its own close, and both at once fight.
      closeAnimation: false,
      slimPinned: false,
      jumpPinnedLook: true,
      compactCards: false,
      cheekyEmpty: false,
      messageStrip: false,
      glanceOff: [],
      smsCodes: false,
      glanceApps: [],
      pauseIdleMinutes: 0,
      wakeAtMinutes: -1,
      // The ones that run on live outside data or your location; weather, news and the like are left awake.
      sleepTypes: ['commute', 'traffic', 'gps'],
      connectionLog: false,
      connectionLogMax: 400,
      connectionLogAutoOffMs: 0,
      connectionLogOffAt: null,

      setCurrentPage: (currentPage) => set({ currentPage }),
      setSettledPage: (settledPage) => set({ settledPage }),
      setNearPage: (nearPage) => set({ nearPage }),
      setIsSearching: (isSearching) => set({ isSearching }),
      setBlurEnabled: (blurEnabled) => set({ blurEnabled }),
      setIsHomeApp: (isHomeApp) => set({ isHomeApp }),
      setIconSource: (iconSource) => set({ iconSource }),
      setInterface: (interfaceId) =>
        set((state) => {
          if (interfaceId === state.interfaceId) return state;
          const { theme, accent, accentTone, surfaceStyle, fontFamily } = state;
          return {
            interfaceId,
            savedLooks: { ...state.savedLooks, [state.interfaceId]: { theme, accent, accentTone, surfaceStyle, fontFamily } },
            ...LOOKS[interfaceId].defaults,
            ...state.savedLooks[interfaceId],
          };
        }),
      setFontFamily: (fontFamily) => set({ fontFamily }),
      setTheme: (theme) => set({ theme }),
      setAccent: (accent) => set({ accent }),
      setAccentTone: (accentTone) => set({ accentTone }),
      setSurfaceStyle: (surfaceStyle) => set({ surfaceStyle }),
      setHapticStrength: (hapticStrength) => set({ hapticStrength: Math.min(1, Math.max(0, hapticStrength)) }),
      setShowPinnedInRoot: (showPinnedInRoot) => set({ showPinnedInRoot }),
      setAutoPinLive: (autoPinLive) => set({ autoPinLive }),
      setUseDrawers: (useDrawers) => set({ useDrawers }),
      setDoubleTapLock: (doubleTapLock) => set({ doubleTapLock }),
      setProgressAsLive: (progressAsLive) => set({ progressAsLive }),
      setLiveInGlance: (liveInGlance) => set({ liveInGlance }),
      setMediaInGlance: (mediaInGlance) => set({ mediaInGlance }),
      setGlanceMedia: (patch) => set((state) => ({ glanceMedia: { ...state.glanceMedia, ...patch } })),
      hideFromLive: (packageName) =>
        set((state) =>
          state.liveHiddenPackages.includes(packageName) ? state : { liveHiddenPackages: [...state.liveHiddenPackages, packageName] },
        ),
      setFolderOpen: (folderOpen) => set({ folderOpen }),
      setWidgetsMatchTheme: (widgetsMatchTheme) => set({ widgetsMatchTheme }),
      setDrawerPosition: (drawerVertical, drawerHorizontal) => set({ drawerVertical, drawerHorizontal }),
      setHidePinnedTiles: (hidePinnedTiles) => set({ hidePinnedTiles }),
      setDemoMode: (demoMode) => set({ demoMode }),
      setRememberPullOut: (rememberPullOut) => set({ rememberPullOut }),
      setOnboarded: (onboarded) => set({ onboarded }),
      setSettingsTourSeen: (settingsTourSeen) => set({ settingsTourSeen }),
      setLastSeenVersion: (lastSeenVersion) => set({ lastSeenVersion }),
      setHomePromptPending: (homePromptPending) => set({ homePromptPending }),
      setPinnedStripOnRoot: (pinnedStripOnRoot) => set({ pinnedStripOnRoot }),
      setSearchHiddenApps: (searchHiddenApps) => set({ searchHiddenApps }),
      setOwnLiveUpdates: (ownLiveUpdates) => set({ ownLiveUpdates }),
      setStopBeeps: (stopBeeps) => set({ stopBeeps }),
      setSearchHiddenShortcuts: (searchHiddenShortcuts) => set({ searchHiddenShortcuts }),
      setCloseAnimation: (closeAnimation) => set({ closeAnimation }),
      setSlimPinned: (slimPinned) => set({ slimPinned }),
      setJumpPinnedLook: (jumpPinnedLook) => set({ jumpPinnedLook }),
      setCompactCards: (compactCards) => set({ compactCards }),
      setCheekyEmpty: (cheekyEmpty) => set({ cheekyEmpty }),
      setMessageStrip: (messageStrip) => set({ messageStrip }),
      toggleGlanceApp: (pkg) => set((state) => ({ glanceApps: state.glanceApps.includes(pkg) ? state.glanceApps.filter((g) => g !== pkg) : [...state.glanceApps, pkg] })),
      toggleGlance: (id) => set((state) => ({ glanceOff: state.glanceOff.includes(id) ? state.glanceOff.filter((g) => g !== id) : [...state.glanceOff, id] })),
      setSmsCodes: (smsCodes) => set({ smsCodes }),
      setPauseIdleMinutes: (pauseIdleMinutes) => set({ pauseIdleMinutes }),
      setWakeAtMinutes: (wakeAtMinutes) => set({ wakeAtMinutes }),
      setConnectionLog: (connectionLog) =>
        set((state) => ({ connectionLog, connectionLogOffAt: connectionLog && state.connectionLogAutoOffMs > 0 ? Date.now() + state.connectionLogAutoOffMs : null })),
      setConnectionLogMax: (connectionLogMax) => set({ connectionLogMax }),
      setConnectionLogAutoOff: (connectionLogAutoOffMs) =>
        set((state) => ({ connectionLogAutoOffMs, connectionLogOffAt: state.connectionLog && connectionLogAutoOffMs > 0 ? Date.now() + connectionLogAutoOffMs : null })),
      setSleeps: (type, sleeps) =>
        set((state) => ({ sleepTypes: sleeps ? [...new Set([...state.sleepTypes, type])] : state.sleepTypes.filter((t) => t !== type) })),
      unhideFromLive: (packageName) =>
        set((state) => ({ liveHiddenPackages: state.liveHiddenPackages.filter((pkg) => pkg !== packageName) })),
    }),
    {
      name: 'canopy.ui',
      version: 4,
      // v1: pinned tiles tuck away by default. v2: Fraunces became Source Serif 4. v3: folderBubbles became folderOpen. v4: Midnight became the Accent theme.
      migrate: (persisted, version) => {
        let state = persisted as Partial<UiState>;
        if (version < 1) state = { ...state, hidePinnedTiles: true };
        if ((state.fontFamily as string) === 'fraunces') state = { ...state, fontFamily: 'source-serif' };
        if (version < 3) {
          const { folderBubbles, ...rest } = state as Partial<UiState> & { folderBubbles?: boolean };
          state = { ...rest, folderOpen: folderBubbles ? 'bubbles' : 'inline' };
        }
        if (version < 4 && (state.theme as string) === 'midnight') state = { ...state, theme: 'accent' };
        return state;
      },
      storage: createJSONStorage(() => mmkvStorage),
      // currentPage isn't persisted: a launcher always reopens on Tiles, not wherever it was left.
      // isHomeApp and isSearching are runtime/device state, not user preference.
      partialize: (state) => ({
        blurEnabled: state.blurEnabled,
        iconSource: state.iconSource,
        interfaceId: state.interfaceId,
        savedLooks: state.savedLooks,
        fontFamily: state.fontFamily,
        theme: state.theme,
        accent: state.accent,
        accentTone: state.accentTone,
        surfaceStyle: state.surfaceStyle,
        hapticStrength: state.hapticStrength,
        showPinnedInRoot: state.showPinnedInRoot,
        autoPinLive: state.autoPinLive,
        liveHiddenPackages: state.liveHiddenPackages,
        progressAsLive: state.progressAsLive,
        liveInGlance: state.liveInGlance,
        mediaInGlance: state.mediaInGlance,
        glanceMedia: state.glanceMedia,
        useDrawers: state.useDrawers,
        doubleTapLock: state.doubleTapLock,
        folderOpen: state.folderOpen,
        widgetsMatchTheme: state.widgetsMatchTheme,
        drawerVertical: state.drawerVertical,
        drawerHorizontal: state.drawerHorizontal,
        hidePinnedTiles: state.hidePinnedTiles,
        rememberPullOut: state.rememberPullOut,
        onboarded: state.onboarded,
        lastSeenVersion: state.lastSeenVersion,
        settingsTourSeen: state.settingsTourSeen,
        homePromptPending: state.homePromptPending,
        pinnedStripOnRoot: state.pinnedStripOnRoot,
        searchHiddenApps: state.searchHiddenApps,
        ownLiveUpdates: state.ownLiveUpdates,
        stopBeeps: state.stopBeeps,
        searchHiddenShortcuts: state.searchHiddenShortcuts,
        closeAnimation: state.closeAnimation,
        slimPinned: state.slimPinned,
        jumpPinnedLook: state.jumpPinnedLook,
        compactCards: state.compactCards,
        cheekyEmpty: state.cheekyEmpty,
        messageStrip: state.messageStrip,
        glanceOff: state.glanceOff,
        smsCodes: state.smsCodes,
        glanceApps: state.glanceApps,
        pauseIdleMinutes: state.pauseIdleMinutes,
        wakeAtMinutes: state.wakeAtMinutes,
        sleepTypes: state.sleepTypes,
        connectionLog: state.connectionLog,
        connectionLogMax: state.connectionLogMax,
        connectionLogAutoOffMs: state.connectionLogAutoOffMs,
        connectionLogOffAt: state.connectionLogOffAt,
      }),
    },
  ),
);
