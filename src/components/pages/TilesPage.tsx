import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Plus } from 'lucide-react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurActiveContext, SurfaceFill } from '@/ui/Surface';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { PageId } from '@/consts/pages';
import { GlanceStrip } from '@/components/pinned/GlanceStrip';
import { PinnedApps, PinnedWidgets, TuckVeil } from '@/components/pinned/PinnedStrip';
import { FolderTile, ShelfOverlays, ShortcutTile } from '@/components/tiles/ShelfTiles';
import { AppPickerSheet } from '@/components/tiles/AppPickerSheet';
import { DrawerEditorSheet } from '@/components/tiles/DrawerEditorSheet';
import { DEFAULT_DRAWER_ICON, DRAWER_ICONS } from '@/consts/drawerIcons';
import { BOTTOM_BAR_SPACE, PAGE_GUTTER } from '@/consts/layout';
import { useHiddenAppsStore } from '@/data/hiddenAppsStore';
import {
  isShelfItem,
  isShortcutKey,
  shortcutKey,
  usePinnedStore,
  useShortcutRefsStore,
  type PinnedFolder,
  type PinnedShortcut,
  type ShortcutRef,
} from '@/data/pinnedStore';
import { useInstalledAppsStore, type InstalledApp } from '@/data/installedAppsStore';
import { messagesVeil, useMessagesStore } from '@/data/messagesStore';
import { useTilesSheetStore } from '@/data/tilesSheetStore';
import { DEFAULT_TILE_SETTINGS, useTilesStore, type Drawer } from '@/data/tilesStore';
import { useUiStore, type DrawerHorizontal } from '@/data/uiStore';
import { registerDropTarget, useDragStore, type DragSource } from '@/drag/dragStore';
import { useAppDragGesture } from '@/drag/useAppDragGesture';
import { useBounceStyle } from '@/launch/bounce';
import { registerAppTile } from '@/launch/launchStore';
import { useAppUsageMinutes, useTotalUsageMinutes } from '@/data/usageStore';
import { useAppActions } from '@/hooks/useAppActions';
import { useAppShortcuts } from '@/hooks/useAppShortcuts';
import { useColors } from '@/hooks/useColors';
import { useIconEpoch } from '@/hooks/useIconEpoch';
import { useOnReturn } from '@/hooks/useOnReturn';
import { useFontFamily } from '@/hooks/useFontFamily';
import { usePageTextShadow } from '@/hooks/usePageTextShadow';
import { useAnyHasNotification, useHasNotification } from '@/hooks/usePackagesWithNotifications';
import { useResolvedAppIcon } from '@/hooks/useResolvedAppIcon';
import { launchShortcut } from '@/native/shortcuts';
import { AppTile, TILE_HEIGHT_RATIO, type TileChip } from '@/ui/AppTile';
import { LockTapArea } from '@/ui/LockTapArea';
import { formatDurationMinutes } from '@/utils/formatDuration';
import { GrowInX } from '@/ui/micro';
import { trayProgress, useStickyStripSpace } from '@/data/pinnedStripStore';
import { haptics } from '@/utils/haptics';
import { pullGate } from '@/assistant/PullDownInvoke';

const COLUMNS = 5;
const CELL_PAD = 4;
/** Swipe-down held this long (without lifting) peeks every drawer open. */
const HOLD_MS = 420;
/** Pulled this far (px), letting go opens the pulled-down At a Glance; less and the veil slides back up. */
const PULL_COMMIT_PX = 110;
/** The hold counts from when the finger stops moving (this much or less between updates, px), so a slow swipe isn't mistaken for it. */
const STILL_PX = 4;
/** A swipe has to have gone this far down before holding still peeks. */
const PEEK_MIN_DISTANCE = 30;
/** If the touch was taken away mid-peek (cancelled, so no lift is ever seen), the peek closes by itself after this. */
const PEEK_SAFETY_MS = 8000;
const PINNED_SOURCE: DragSource = { kind: 'pinned' };

/** A drawer holds apps, and shortcut tiles moved into it. */
type DrawerMember = { kind: 'app'; key: string; app: InstalledApp } | { kind: 'shortcut'; key: string; ref: ShortcutRef };
/** Pulled this far (px) - the tray follows the finger one for one - letting go finishes opening / closing. */
const TRAY_COMMIT_PX = 130;
const TRAY_FLICK = 500;
/** The tray's frost rises with it and stays while it's up. */
const VEIL_APPEAR_MS = 300;
/** Folded away, the pinned cards leave this much at the top (the veil's peeking edge). */
const FREED_TOP_KEEP = 18;
/** Frosted room above the tray's tiles. */
const TRAY_TOP_ROOM = 4;
/** The lit edge along the tray's top border. */
const VEIL_GLOW_HEIGHT = 56;

/**
 * Tiles - the home page. Pinned widgets at the top; drawers as big heavy names
 * in the lower-middle of the screen; pinned apps beneath them, above the bar. Tap a name to open it inline as a 5-column grid
 * of tiles. Swipe down to close everything (again to restore); swipe down and
 * hold to peek every drawer until you let go.
 */
export function TilesPage() {
  const drawers = useTilesStore((state) => state.drawers);
  const apps = useInstalledAppsStore((state) => state.apps);
  const hidden = useHiddenAppsStore((state) => state.hiddenAppPackages);
  const openEditor = useTilesSheetStore((state) => state.openEditor);
  const drawerVertical = useUiStore((state) => state.drawerVertical);
  const drawerHorizontal = useUiStore((state) => state.drawerHorizontal);
  const colors = useColors();
  const fonts = useFontFamily();
  const insets = useSafeAreaInsets();
  const shadow = usePageTextShadow();
  const { width, height } = useWindowDimensions();
  // A tile held or dragged: the page holds still and its own swipes stand aside.
  const holding = useDragStore((state) => state.holding || state.drag !== null);

  // --- tucked-away pinned tiles (Settings → Tuck pinned tiles away) ---
  const hidePinnedTiles = useUiStore((state) => state.hidePinnedTiles);
  const stickyStrip = useUiStore((state) => state.pinnedStripOnRoot);
  const stickySpace = useStickyStripSpace();
  const hasPinnedApps = usePinnedStore((state) => state.items.some(isShelfItem));
  const useDrawers = useUiStore((state) => state.useDrawers);
  // Without drawers the pinned tiles are the page: always shown, never tucked away.
  const trayMode = useDrawers && hidePinnedTiles && hasPinnedApps;
  /** 0 = tucked below the screen, 1 = up. Follows the finger mid-swipe. */
  // Shared, so the sticky pinned strip (drawn over every page) can fold with it too.
  const tray = trayProgress;
  const [trayOpen, setTrayOpen] = useState(false);
  /** The tray's blur runs only while it's up or moving. */
  const [veilLive, setVeilLive] = useState(false);
  const veilLiveRef = useRef(false);
  useEffect(() => {
    veilLiveRef.current = veilLive;
  }, [veilLive]);
  const trayOpenRef = useRef(false);
  /** How far the tray travels between tucked away and up (px): what a finger drag is measured against. */
  const trayTravel = useRef(600);
  const trayModeRef = useRef(trayMode);
  const [trayHeight, setTrayHeight] = useState(0);

  /**
   * The frost behind the tray: rises with it and stays while it's up.
   * 1 = following the tray, 0 = off.
   */
  const veilFade = useSharedValue(0);

  const setTray = useCallback(
    (open: boolean, quiet = false, flickVelocity?: number) => {
      const wasOpen = trayOpenRef.current;
      const settled = (finished?: boolean) => {
        'worklet';
        if (!finished) return;
        // Up: the frost stays behind the tiles. Fully tucked away: its blur can rest.
        if (!open) {
          // Fully tucked away: the veil's blur can rest.
          runOnJS(setVeilLive)(false);
        }
      };
      tray.value =
        flickVelocity === undefined
          ? withTiming(open ? 1 : 0, { duration: open ? VEIL_APPEAR_MS : 240 }, settled)
          : // A flick carries on at the speed of the finger (px/s -> tray progress/s), no overshoot.
            withSpring(open ? 1 : 0, { velocity: -flickVelocity / trayTravel.current, damping: 30, stiffness: 320, mass: 1, overshootClamping: true }, settled);
      // Opening from tucked away: the frost comes up with it (already there mid-drag).
      if (open && !wasOpen) {
        veilFade.value = 1;
        setVeilLive(true);
      }
      if (!quiet && open !== trayOpenRef.current) haptics.grow();
      trayOpenRef.current = open;
      setTrayOpen(open);
    },
    [tray, veilFade],
  );

  // Coming back to Leaf (or the page remounting) after a long time away - say from opening an app
  // off the tray: the shelf's state is split between the shared progress (what's drawn) and this
  // component's own flags, and either can be the one that got reset. If either says it was up, it
  // was up: put both back, so no swipe down and up is needed to wake it. (Settings → Remember pull out drawer state; off, it
  // comes back tucked away instead.)
  useEffect(() => {
    const restore = () => {
      if (!trayModeRef.current) return;
      const wasUp = trayOpenRef.current || tray.value > 0.5;
      if (!wasUp) {
        // It was meant to be tucked away, but a slide cut off by leaving the app can park it part-way up: finish tucking it.
        if (tray.value >= 0.02) {
          cancelAnimation(tray);
          tray.value = 0;
          setVeilLive(false);
        }
        return;
      }
      cancelAnimation(tray);
      tray.value = 1;
      veilFade.value = 1;
      setVeilLive(true);
      trayOpenRef.current = true;
      setTrayOpen(true);
    };
    const returned = () => {
      if (useUiStore.getState().rememberPullOut) return restore();
      // Not remembered: whatever was up comes back tucked away.
      if (!trayModeRef.current || (!trayOpenRef.current && tray.value < 0.02)) return;
      setTray(false, true);
    };
    returned();
    let retries: ReturnType<typeof setTimeout>[] = [];
    const sub = AppState.addEventListener('change', (state) => {
      retries.forEach(clearTimeout);
      retries = [];
      if (state !== 'active') return;
      returned();
      // The first write can land while the UI thread is still waking: say it again a moment later.
      retries = [setTimeout(returned, 120), setTimeout(returned, 450)];
    });
    return () => {
      retries.forEach(clearTimeout);
      sub.remove();
    };
  }, [tray, veilFade, setTray]);

  /**
   * What's drawn and what the flags say can disagree (the shelf got put away without the flags hearing,
   * or the other way round). The drawn state is the truth: at the start of a swipe the flags follow it,
   * so the first swipe does the right thing instead of needing one the wrong way round to fix it.
   */
  const reconcileTray = useCallback(() => {
    if (!trayModeRef.current) return;
    const drawn = tray.value;
    if (trayOpenRef.current && drawn < 0.02) {
      trayOpenRef.current = false;
      setTrayOpen(false);
    } else if (!trayOpenRef.current && drawn > 0.98) {
      trayOpenRef.current = true;
      setTrayOpen(true);
    }
  }, [tray]);

  useEffect(() => {
    trayModeRef.current = trayMode;
    if (!trayMode && trayOpenRef.current) setTray(false);
  }, [trayMode, setTray]);

  // Changing page - arriving on Tiles from Root, the Drawer or Back, or leaving it - tucks the pinned tiles away, so they never
  // sit up by themselves (and the cards over the other pages fold back out); with "Remember pull out drawer state" on they stay as
  // they were instead. Either way a tile being dragged over from the Drawer brings the tray up: it needs it to be dropped onto.
  useEffect(
    () =>
      useUiStore.subscribe((state, prev) => {
        if (state.settledPage === prev.settledPage || !trayModeRef.current) return;
        if (state.settledPage === PageId.Tiles && useDragStore.getState().drag !== null) {
          if (!trayOpenRef.current) setTray(true);
          return;
        }
        if (state.rememberPullOut) {
          // Flags and drawing can disagree after a swipe was cut short: the drawing is the truth.
          if (state.settledPage === PageId.Tiles) reconcileTray();
          return;
        }
        if (trayOpenRef.current || tray.value >= 0.02) setTray(false, true);
      }),
    [setTray, reconcileTray, tray],
  );

  // Back tucks them away again.
  useEffect(() => {
    if (!trayOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setTray(false);
      return true;
    });
    return () => sub.remove();
  }, [trayOpen, setTray]);

  // Rounded down a hair so five cells (or 2+1+2 with wide tiles) always fit a row: with the exact
  // fraction, float error in the sum could push the last tile of a full row onto the next one.
  const cell = Math.floor(((width - 2 * (PAGE_GUTTER - CELL_PAD)) / COLUMNS) * 100) / 100 - 0.01;

  /** Launchable, visible apps by package - drawers skip anything uninstalled or hidden. */
  const appsByPackage = useMemo(() => {
    const hiddenSet = new Set(hidden);
    return new Map(apps.filter((app) => !hiddenSet.has(app.packageName)).map((app) => [app.packageName, app]));
  }, [apps, hidden]);

  // --- scroll: bring a just-opened drawer into view ---
  const scrollRef = useRef<ScrollView>(null);
  const scrollY = useRef(0);
  const viewportH = useRef(0);
  const contentH = useRef(0);
  const sectionY = useRef(new Map<string, number>());
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollY.current = e.nativeEvent.contentOffset.y;
    pullGate.atTop[PageId.Tiles].value = scrollY.current <= 1 ? 1 : 0;
  }, []);

  const toggle = useCallback(
    (id: string) => {
      const opening = !useTilesStore.getState().openDrawerIds.includes(id);
      useTilesStore.getState().toggleDrawer(id);
      if (!opening) return;
      // After the grid lays out, scroll so the drawer's header sits near the top.
      // A no-op while everything still fits on screen (nothing to scroll).
      setTimeout(() => {
        const y = sectionY.current.get(id);
        if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - insets.top - 12), animated: true });
      }, 60);
    },
    [insets.top],
  );

  // --- swipe down: collapse/restore; swipe down and hold: peek all ---
  const pullingVeil = useRef(false);
  /** Let go early (or the touch was taken): the conversations veil slides back up. */
  const cancelPull = useCallback(() => {
    if (!pullingVeil.current) return;
    pullingVeil.current = false;
    messagesVeil.progress.value = withTiming(0, { duration: 200 });
    setTimeout(() => useMessagesStore.getState().setPulling(false), 220);
  }, []);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peekSnapshot = useRef<string[] | null>(null);
  const startedAtTop = useRef(true);
  /** This swipe drives the pinned-tiles tray (up to reveal, down to tuck away). */
  const drivingTray = useRef(false);
  const directionDecided = useRef(false);
  /** The swipe began on the bottom bar (the search pill or the Leaf button): that's the bar's, never the tray's. */
  const fromBar = useRef(false);
  const barTop = useRef(Infinity);
  useEffect(() => {
    barTop.current = height - insets.bottom - BOTTOM_BAR_SPACE;
  }, [height, insets.bottom]);

  const clearHold = useCallback(() => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
  }, []);
  const lastY = useRef(0);
  const safetyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Close a peek: back to the drawers that were open before it. */
  const endPeek = useCallback(() => {
    if (safetyTimer.current) clearTimeout(safetyTimer.current);
    safetyTimer.current = null;
    if (!peekSnapshot.current) return;
    useTilesStore.getState().endPeekAllDrawers(peekSnapshot.current);
    peekSnapshot.current = null;
  }, []);
  /** Open every drawer (remembering what was open). */
  const startPeek = useCallback(() => {
    holdTimer.current = null;
    if (peekSnapshot.current) return;
    cancelPull();
    peekSnapshot.current = useTilesStore.getState().openDrawerIds;
    useTilesStore.getState().peekAllDrawers();
    // Every drawer fades its own rows in at once: one run of pops for the lot, not one per drawer (a new buzz cuts the last off).
    peekingAll = true;
    setTimeout(() => {
      peekingAll = false;
    }, OPENING_MS);
    haptics.expand(Math.min(FADE_ROWS, useTilesStore.getState().drawers.length), ROW_STAGGER_MS);
  }, [cancelPull]);

  const swipe = useMemo(() => {
    const native = Gesture.Native();
    const pan = Gesture.Pan()
      .runOnJS(true)
      .activeOffsetY([-15, 15])
      .failOffsetX([-20, 20])
      .simultaneousWithExternalGesture(native)
      .onBegin((e) => {
        fromBar.current = e.absoluteY >= barTop.current;
        // A peek whose touch was taken away is still open: the next touch closes it.
        endPeek();
      })
      .onStart(() => {
        // Which way it's going isn't known yet at activation (translation
        // reads 0 here) - the first movement decides, in onUpdate.
        directionDecided.current = false;
        drivingTray.current = false;
        startedAtTop.current = false;
        reconcileTray();
      })
      .onUpdate((e) => {
        // Started on the bar: its own gesture (hold for the Leaf menu, tap for search) has this touch.
        if (fromBar.current) return;
        if (!directionDecided.current) {
          if (e.translationY === 0) return;
          directionDecided.current = true;
          const dragState = useDragStore.getState();
          if (dragState.holding || dragState.drag) return;
          const up = e.translationY < 0;
          const atBottom = scrollY.current + viewportH.current >= contentH.current - 2;
          // Up from the bottom of the page brings the tray up; down while it's up tucks it away.
          drivingTray.current = trayModeRef.current && (up ? !trayOpenRef.current && atBottom : trayOpenRef.current);
          if (!drivingTray.current && !up) {
            // Down: collapse / restore drawers on release, or hold to peek them all.
            startedAtTop.current = scrollY.current <= 1;
            lastY.current = e.translationY;
          }
        }
        // Down from the top: the conversations veil follows the finger (one for one), like Leaf Assistant's pull-down.
        if (!drivingTray.current && startedAtTop.current && !peekSnapshot.current && e.translationY > 0) {
          if (!pullingVeil.current) {
            pullingVeil.current = true;
            useMessagesStore.getState().setPulling(true);
          }
          messagesVeil.drag.value = 0;
          messagesVeil.progress.value = Math.min(1, e.translationY / height);
        }
        // Down from the top and then held still: the hold is timed from the last movement, so only a pause peeks.
        if (!drivingTray.current && startedAtTop.current && !peekSnapshot.current) {
          const moved = Math.abs(e.translationY - lastY.current) > STILL_PX;
          lastY.current = e.translationY;
          if (moved || !holdTimer.current) {
            clearHold();
            if (e.translationY > PEEK_MIN_DISTANCE) holdTimer.current = setTimeout(startPeek, HOLD_MS);
          }
        }
        if (!drivingTray.current) return;
        // Pulling it up: the frost rises with the finger. Pushing it down: no frost.
        // Always restored here - a quick swipe back up can land while the last
        // one's frost was still clearing (or its blur being switched off).
        if (!trayOpenRef.current && (veilFade.value !== 1 || !veilLiveRef.current)) {
          veilLiveRef.current = true;
          veilFade.value = 1;
          setVeilLive(true);
        }
        // One for one: the tray's top edge sits under the finger, as the assistant's veil does.
        const moved = -e.translationY / trayTravel.current;
        tray.value = Math.min(1, Math.max(0, (trayOpenRef.current ? 1 : 0) + moved));
      })
      .onEnd((e) => {
        clearHold();
        if (drivingTray.current) {
          drivingTray.current = false;
          const opening = !trayOpenRef.current;
          const share = opening ? tray.value : 1 - tray.value;
          const flick = opening ? e.velocityY < -TRAY_FLICK : e.velocityY > TRAY_FLICK;
          const done = share * trayTravel.current > TRAY_COMMIT_PX || flick;
          setTray(opening ? done : !done, false, flick ? e.velocityY : undefined);
          return;
        }
        if (peekSnapshot.current) {
          endPeek();
        } else if (pullingVeil.current) {
          // Pulled far enough (or flicked): the veil carries on down and opens. Otherwise it slides back up.
          if (e.translationY > PULL_COMMIT_PX || e.velocityY > 700) {
            haptics.grow();
            pullingVeil.current = false;
            useMessagesStore.getState().setOpen(true);
            useMessagesStore.getState().setPulling(false);
          } else {
            cancelPull();
          }
        }
      })
      .onFinalize((_e, success) => {
        clearHold();
        if (!success) cancelPull();
        // Cancelled mid-drag: settle back where it was.
        if (drivingTray.current) {
          drivingTray.current = false;
          setTray(trayOpenRef.current);
        }
        // Cancelled (not lifted) while peeking: opening every drawer reshuffles the page under the finger and the touch can be
        // taken away. Closing them then is what made the peek vanish at once; they stay until the next touch (or a safety timer).
        if (peekSnapshot.current && !success) {
          if (safetyTimer.current) clearTimeout(safetyTimer.current);
          safetyTimer.current = setTimeout(endPeek, PEEK_SAFETY_MS);
        } else {
          endPeek();
        }
      });
    return { native, pan };
  }, [cancelPull, clearHold, endPeek, height, reconcileTray, setTray, startPeek, tray, veilFade]);

  const trayBottom = insets.bottom + BOTTOM_BAR_SPACE + 6;
  const showStrip = useUiStore((state) => state.messageStrip);
  // The strip floats over the page, so the drawers keep clear of it: its height is added to the scroll's bottom padding.
  const [stripH, setStripH] = useState(0);
  const stripRoom = showStrip && stripH > 0 ? stripH + 8 : 0;
  // The slim conversations card rides up with the page when a reply needs room for the keyboard.
  const stripStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -messagesVeil.lift.value }] }));
  if (trayHeight > 0) trayTravel.current = trayHeight + trayBottom;
  // Drawers move up by the tray's height, into the space the widgets left.
  const trayRoomStyle = useAnimatedStyle(() => ({ height: tray.value * (trayHeight + 8) }));
  // Sticky strip: as the tray tucks the pinned cards away, the room they leave at the top
  // opens up for the drawers, which the tray is pushing up. The scroll area slides up by it
  // and its content slides back down by the same: on screen only the top edge (where the
  // drawers get clipped) moves up. Slid on the GPU, not re-laid out.
  const freedTop = stickyStrip && stickySpace ? Math.max(0, stickySpace - FREED_TOP_KEEP) : 0;
  const drawersLiftStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -tray.value * freedTop }] }));
  // The message veil coming down pushes the drawers on down into the search bar, on its own animation.
  const pushStyle = useAnimatedStyle(() => {
    const p = Math.max(0, messagesVeil.progress.value + messagesVeil.drag.value / height);
    return { opacity: 1 - Math.min(1, p * 1.2), transform: [{ translateY: p * height * 0.45 - messagesVeil.lift.value }] };
  });
  // Middle and bottom: the content gives the whole lift back, staying where the tray's room puts it.
  // Top: nothing sits between the cards and the drawers to take up the freed space, so the content
  // keeps the lift and rides up with it - on the tray's own progress, so it animates with the swipe
  // (and follows the finger) instead of jumping.
  const stayShare = drawerVertical === 'top' ? 0 : 1;
  const contentCounterStyle = useAnimatedStyle(() => ({ transform: [{ translateY: tray.value * freedTop * stayShare }] }));
  // A blur rises from the bottom, fading in behind the tiles.
  // The frost behind the tray: rides up with it (same travel, so it follows the finger) and fades in.
  const frostStyle = useAnimatedStyle(() => ({
    opacity: tray.value * veilFade.value,
    transform: [{ translateY: (1 - tray.value) * (trayHeight + trayBottom) }],
  }));
  // The veil's lit edge: rides the tray's top border exactly (same travel, so it follows the finger),
  // stretching out of the edge as it comes up. No frost - the tiles bring their own surface.
  const veilStyle = useAnimatedStyle(() => ({
    opacity: interpolate(tray.value, [0, 0.25, 1], [0, 1, 0.9]) * veilFade.value,
    transformOrigin: 'top',
    transform: [{ translateY: (1 - tray.value) * (trayHeight + trayBottom) }, { scaleY: interpolate(tray.value, [0, 1], [0.35, 1]) }],
  }));
  // Tucked below the screen (behind the bar) until swiped up.
  const trayStyle = useAnimatedStyle(() => ({
    opacity: interpolate(tray.value, [0, 0.4, 1], [0, 0.8, 1]),
    transform: [{ translateY: (1 - tray.value) * (trayHeight + trayBottom) }],
  }));
  const handleStyle = useAnimatedStyle(() => ({ opacity: 1 - tray.value }));

  const renderPinnedApp = useCallback(
    (packageName: string) => {
      const app = appsByPackage.get(packageName);
      return app ? <TileCell app={app} cell={cell} source={PINNED_SOURCE} targetId={`pinned:${packageName}`} /> : null;
    },
    [appsByPackage, cell],
  );
  const shelfTileHeight = (cell - 2 * CELL_PAD) * TILE_HEIGHT_RATIO;
  const renderPinnedShortcut = useCallback(
    (item: PinnedShortcut) => (
      <ShortcutTile
        shortcut={{ packageName: item.packageName, shortcutId: item.shortcutId, label: item.label, iconUri: item.iconUri }}
        cell={cell}
        pad={CELL_PAD}
        tileHeight={shelfTileHeight}
        source={PINNED_SOURCE}
        targetId={`pinned:${shortcutKey(item.packageName, item.shortcutId)}`}
      />
    ),
    [cell, shelfTileHeight],
  );
  const renderPinnedFolder = useCallback(
    (item: PinnedFolder) => <FolderTile folder={item} cell={cell} pad={CELL_PAD} tileHeight={shelfTileHeight} source={PINNED_SOURCE} />,
    [cell, shelfTileHeight],
  );

  // A member of the open folder: a real tile (tap, hold for its sheet, drag it out). It isn't a place to drop things.
  const refs = useShortcutRefsStore((state) => state.refs);
  const renderFolderMember = useCallback(
    (key: string) => {
      if (isShortcutKey(key)) {
        const ref = refs[key];
        return ref ? (
          <ShortcutTile shortcut={ref} cell={cell} pad={CELL_PAD} tileHeight={shelfTileHeight} source={PINNED_SOURCE} targetId={`member:${key}`} />
        ) : null;
      }
      const app = appsByPackage.get(key);
      return app ? <TileCell app={app} cell={cell} source={PINNED_SOURCE} targetId={`member:${key}`} /> : null;
    },
    [refs, appsByPackage, cell, shelfTileHeight],
  );

  // Leaf Assistant's pull-down stands aside while a tile is held or dragged, and while the tray is up (a pull down tucks it away).
  useEffect(() => {
    pullGate.blocked.value = holding || trayOpen ? 1 : 0;
    return () => {
      pullGate.blocked.value = 0;
    };
  }, [holding, trayOpen]);

  const isEmpty = useDrawers && drawers.length === 0;

  return (
    <View style={styles.container}>
      <GestureDetector gesture={swipe.pan}>
        <View style={styles.container}>
          <Animated.View style={[styles.container, pushStyle]}>
          <Animated.View style={[styles.container, drawersLiftStyle]}>
          <GestureDetector gesture={swipe.native}>
            <ScrollView
              ref={scrollRef}
              onScroll={onScroll}
              scrollEnabled={!holding}
              onLayout={(e: LayoutChangeEvent) => {
                viewportH.current = e.nativeEvent.layout.height;
              }}
              onContentSizeChange={(_w, h) => {
                contentH.current = h;
              }}
              scrollEventThrottle={32}
              showsVerticalScrollIndicator={false}
              // Under the sticky pinned strip, tiles clip at its edge instead of sliding beneath it.
              style={stickyStrip && stickySpace ? { marginTop: insets.top + stickySpace } : undefined}
              contentContainerStyle={[
                styles.content,
                {
                  paddingTop: stickyStrip && stickySpace ? 0 : insets.top + 8,
                  paddingBottom: insets.bottom + BOTTOM_BAR_SPACE + 36 + stripRoom,
                  paddingHorizontal: PAGE_GUTTER - CELL_PAD,
                },
              ]}
            >
              <Animated.View style={[styles.content, contentCounterStyle]}>
              {/* Pinned widgets always sit at the top of the screen. */}
              {/* With the tray tucking pinned tiles away, pulling it up folds these away card by card.
                  Sticky (Settings): the strip is drawn over every page instead, and the scroll starts below it. */}
              {stickyStrip ? null : (
                trayMode ? (
                  <TuckVeil progress={tray} reachUp={insets.top + 8}>
                    <PinnedWidgets fold={tray} />
                  </TuckVeil>
                ) : (
                  <PinnedWidgets />
                )
              )}
              {/* Drawer position (Settings): spacers above / below place the drawers top, middle or bottom. */}
              {!useDrawers || drawerVertical !== 'top' ? <LockTapArea style={styles.spacer} /> : null}
              {isEmpty ? (
                <View style={styles.empty}>
                  <Text style={[styles.emptyTitle, shadow, { color: colors.onPage, fontFamily: fonts.heavy }]}>No drawers yet</Text>
                  <Text style={[styles.emptyText, shadow, { color: colors.onPageMuted, fontFamily: fonts.regular }]}>
                    Drawers group your apps. Make one here, or hold Leaf and pick New drawer.
                  </Text>
                  <Pressable
                    onPress={() => openEditor(null)}
                    style={({ pressed }) => [styles.emptyButton, { backgroundColor: colors.text, opacity: pressed ? 0.85 : 1 }]}
                  >
                    <Plus size={18} color={colors.backgroundSolid} />
                    <Text style={[styles.emptyButtonLabel, { color: colors.backgroundSolid, fontFamily: fonts.semibold }]}>
                      New drawer
                    </Text>
                  </Pressable>
                </View>
              ) : useDrawers ? (
                drawers.map((drawer) => (
                  <Animated.View
                    key={drawer.id}
                    onLayout={(e: LayoutChangeEvent) => sectionY.current.set(drawer.id, e.nativeEvent.layout.y)}
                  >
                    <DrawerSection
                      drawer={drawer}
                      appsByPackage={appsByPackage}
                      cell={cell}
                      onToggle={toggle}
                      onEdit={openEditor}
                      align={drawerHorizontal}
                    />
                  </Animated.View>
                ))
              ) : null}
              {useDrawers && drawerVertical !== 'bottom' ? <LockTapArea style={styles.spacer} /> : null}
              {/* Pinned apps sit at the bottom, just above the bar - unless tucked away. */}
              {trayMode ? <Animated.View style={trayRoomStyle} /> : (
                <View style={styles.pinned}>
                  <PinnedApps renderApp={renderPinnedApp} renderShortcut={renderPinnedShortcut} renderFolder={renderPinnedFolder} renderFolderMember={renderFolderMember} />
                </View>
              )}
              </Animated.View>
            </ScrollView>
          </GestureDetector>
          </Animated.View>
          </Animated.View>

          {/* At a Glance: the slim card, centred, a little above the search bar. */}
          {showStrip ? (
            <Animated.View
              pointerEvents="box-none"
              style={[styles.strip, { bottom: trayBottom + 8 }, stripStyle]}
              onLayout={(e: LayoutChangeEvent) => setStripH(e.nativeEvent.layout.height)}
            >
              <GlanceStrip />
            </Animated.View>
          ) : null}

          {trayMode ? (
            <>
              <Animated.View
                pointerEvents="none"
                // Reaches well above the tiles, so they sit inside the frost with room on top.
                style={[styles.frost, { height: trayHeight + trayBottom + 28 + TRAY_TOP_ROOM }, frostStyle]}
              >
                <BlurActiveContext.Provider value={veilLive}>
                  <SurfaceFill material="card" borderRadius={28} />
                </BlurActiveContext.Provider>
              </Animated.View>
              <Animated.View
                pointerEvents="none"
                // Starts at the tray's top border and glows down into it.
                style={[styles.veil, { bottom: trayBottom + trayHeight - VEIL_GLOW_HEIGHT + TRAY_TOP_ROOM }, veilStyle]}
              >
                <Svg width="100%" height={VEIL_GLOW_HEIGHT}>
                  <Defs>
                    <LinearGradient id="trayGlow" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.22} />
                      <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
                    </LinearGradient>
                  </Defs>
                  <Rect x="0" y="0" width="100%" height={VEIL_GLOW_HEIGHT} fill="url(#trayGlow)" />
                </Svg>
              </Animated.View>
              <Animated.View
                style={[styles.tray, { bottom: trayBottom, paddingHorizontal: PAGE_GUTTER - CELL_PAD }, trayStyle]}
                pointerEvents={trayOpen ? 'box-none' : 'none'}
                onLayout={(e: LayoutChangeEvent) => setTrayHeight(e.nativeEvent.layout.height)}
              >
                <PinnedApps renderApp={renderPinnedApp} renderShortcut={renderPinnedShortcut} renderFolder={renderPinnedFolder} renderFolderMember={renderFolderMember} />
              </Animated.View>
              {/* A faint hint that something waits below. */}
              <Animated.View pointerEvents="none" style={[styles.trayHandle, { bottom: trayBottom - 2, backgroundColor: colors.onPageFaint }, handleStyle]} />
            </>
          ) : null}
        </View>
      </GestureDetector>

      <DrawerEditorSheet />
      <AppPickerSheet />
      {/* A shelf folder's apps springing out, and the folder editor. */}
      <ShelfOverlays />
    </View>
  );
}

const DrawerSection = memo(function DrawerSection({
  drawer,
  appsByPackage,
  cell,
  onToggle,
  onEdit,
  align,
}: {
  drawer: Drawer;
  appsByPackage: Map<string, InstalledApp>;
  cell: number;
  onToggle: (id: string) => void;
  onEdit: (id: string) => void;
  /** Where drawer names line up (Settings → Drawer position). */
  align: DrawerHorizontal;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  // Its own subscription: opening a drawer re-renders that drawer, not the page and its siblings.
  const isOpen = useTilesStore((state) => state.openDrawerIds.includes(drawer.id));
  const openPicker = useTilesSheetStore((state) => state.openPicker);
  const shadow = usePageTextShadow();
  const minutes = useTotalUsageMinutes(drawer.packageNames);
  const hasNotification = useAnyHasNotification(drawer.packageNames);
  const Glyph = DRAWER_ICONS[drawer.iconKey] ?? DRAWER_ICONS[DEFAULT_DRAWER_ICON];
  // A tile dragged over this drawer (its name, or anywhere in it).
  const targeted = useDragStore(
    (state) => state.hover === `drawer:${drawer.id}` || state.hover === `add:${drawer.id}` || !!state.hover?.startsWith(`cell:${drawer.id}:`),
  );
  const addTargeted = useDragStore((state) => state.hover === `add:${drawer.id}`);

  // Apps, and shortcut tiles moved into the drawer (`sc:` members).
  const shortcutRefs = useShortcutRefsStore((state) => state.refs);
  const members = useMemo(
    () =>
      drawer.packageNames.flatMap((key): DrawerMember[] => {
        if (isShortcutKey(key)) {
          const ref = shortcutRefs[key];
          return ref ? [{ kind: 'shortcut', key, ref }] : [];
        }
        const app = appsByPackage.get(key);
        return app ? [{ kind: 'app', key, app }] : [];
      }),
    [drawer.packageNames, appsByPackage, shortcutRefs],
  );
  // Big drawers open in batches: the first tiles mount at once, the rest over
  // the next few frames (same-size stand-ins hold their places meanwhile).
  const mounted = useProgressiveCount(members.length, isOpen);
  const wideSet = useTilesStore((state) => state.tileSettings);

  // Just opened (for the fade-in: set while rendering, so the first tiles already know), and the faint click for each of the first rows that fade in.
  const [opening, setOpening] = useState(false);
  const [prevOpen, setPrevOpen] = useState(isOpen);
  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    setOpening(isOpen);
  }
  const clicks = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    clicks.current.forEach(clearTimeout);
    clicks.current = [];
    if (!opening || members.length === 0) return;
    clicks.current.push(setTimeout(() => setOpening(false), OPENING_MS));
    // A pop per row as each fades in (a peek of all the drawers plays its own).
    if (!peekingAll) haptics.expand(Math.min(FADE_ROWS, Math.ceil(members.length / COLUMNS)), ROW_STAGGER_MS);
  }, [opening, members.length]);
  useEffect(
    () => () => {
      clicks.current.forEach(clearTimeout);
    },
    [],
  );
  // Which row each member lands on (a wide tile takes two columns).
  const rowOf = useMemo(() => {
    let used = 0;
    let row = 0;
    return members.map((member) => {
      const span = wideSet[member.key]?.wide ? 2 : 1;
      if (used + span > COLUMNS) {
        row += 1;
        used = 0;
      }
      used += span;
      return row;
    });
  }, [members, wideSet]);

  // Every return from another app rebuilds the open grid's views from scratch, so none can come back blank.
  const returnEpoch = useIconEpoch();

  const usage = formatDurationMinutes(minutes);
  const source = useMemo(() => ({ kind: 'drawer', drawerId: drawer.id }) as const, [drawer.id]);

  return (
    // The whole drawer (name and grid) is a drop target: dropped here, a tile joins it.
    <View ref={(view) => registerDropTarget(`drawer:${drawer.id}`, view, 0)} collapsable={false}>
      <Pressable
        onPress={() => onToggle(drawer.id)}
        onLongPress={() => onEdit(drawer.id)}
        delayLongPress={380}
        style={[styles.header, align !== 'left' && { alignSelf: align === 'center' ? 'center' : 'flex-end' }]}
      >
        <View style={styles.glyph}>
          {/* Open (or targeted by a drag) drawers light their glyph in the accent. */}
          <Glyph size={17} color={isOpen || targeted ? colors.accent : colors.onPageMuted} strokeWidth={2.2} />
        </View>
        <Text style={[styles.name, shadow, { color: targeted ? colors.accent : colors.onPage, fontFamily: fonts.heavy }]} numberOfLines={1}>
          {drawer.name}
        </Text>
        {hasNotification ? <GrowInX style={[styles.dash, { backgroundColor: colors.accent }]} /> : null}
        {/* Left-aligned: usage sits at the far right. Centred / right: it follows the name. */}
        {align === 'left' ? <View style={styles.headerFill} /> : null}
        {usage ? (
          <Text style={[styles.usage, shadow, { color: colors.onPageFaint, fontFamily: fonts.medium }]}>{usage}</Text>
        ) : null}
      </Pressable>

      <Collapse open={isOpen}>
        <View key={returnEpoch} style={styles.grid}>
          {members.map((member, index) =>
            index < mounted ? (
              <RowFade key={member.key} row={rowOf[index]} animate={opening && rowOf[index] < FADE_ROWS}>
                {member.kind === 'app' ? (
                  <TileCell app={member.app} cell={cell} source={source} targetId={`cell:${drawer.id}:${member.key}`} />
                ) : (
                  <ShortcutTile
                    shortcut={member.ref}
                    cell={cell}
                    pad={CELL_PAD}
                    tileHeight={(cell - 2 * CELL_PAD) * TILE_HEIGHT_RATIO}
                    source={source}
                    targetId={`cell:${drawer.id}:${member.key}`}
                  />
                )}
              </RowFade>
            ) : (
              <View
                key={member.key}
                style={{ width: wideSet[member.key]?.wide ? cell * 2 : cell, height: (cell - 2 * CELL_PAD) * TILE_HEIGHT_RATIO + 2 * CELL_PAD }}
              />
            ),
          )}
          <View style={{ width: cell, padding: CELL_PAD }} ref={(view) => registerDropTarget(`add:${drawer.id}`, view, 1)} collapsable={false}>
            <Pressable
              onPress={() => openPicker(drawer.id)}
              style={({ pressed }) => [
                styles.addTile,
                {
                  height: (cell - 2 * CELL_PAD) * TILE_HEIGHT_RATIO,
                  borderColor: addTargeted ? colors.accent : colors.borderStrong,
                },
                pressed && { backgroundColor: colors.tilePressed },
              ]}
            >
              <Plus size={20} color={addTargeted ? colors.accent : colors.onPageFaint} />
            </Pressable>
          </View>
        </View>
      </Collapse>
    </View>
  );
});

/** Opening a drawer: its apps fade in from the top, a row at a time. Rows past this many just appear. */
const FADE_ROWS = 4;
/** True while swipe-down-and-hold opens every drawer, so each one doesn't play its own haptic run over the whole gesture's. */
let peekingAll = false;
const ROW_STAGGER_MS = 50;
const ROW_FADE_MS = 170;
const ROW_DROP = 12;
/** A tile mounting this soon after its drawer opened is part of the opening (the rest of a big drawer mounts a few frames later). */
const OPENING_MS = 500;

/** A drawer's grid fades out this fast - its space appears and goes at once. */
const FADE_OUT_MS = 80;

/**
 * A drawer's grid opening and closing. Instant: the grid takes its place at its
 * full height on the very first frame (the drawers below move at once) and only
 * fades - no height animation to wait on, no measuring pass. Closed, it unmounts.
 */
function Collapse({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [present, setPresent] = useState(open);
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setPresent(true);
  }
  const shown = useSharedValue(open ? 1 : 0);

  useEffect(() => {
    if (open) {
      // In at once: the apps fade in row by row themselves (RowFade).
      shown.value = 1;
      return;
    }
    shown.value = withTiming(0, { duration: FADE_OUT_MS });
    // A timer, not the animation's callback: a lost animation must never leave the grid mounted.
    const timer = setTimeout(() => setPresent(false), FADE_OUT_MS + 20);
    return () => clearTimeout(timer);
  }, [open, shown]);

  // Coming back from an app: an open drawer's grid is fully there, whatever the fade left behind.
  useOnReturn(() => {
    if (open) shown.value = 1;
  });

  const style = useAnimatedStyle(() => ({ opacity: shown.value }));

  if (!present) return null;
  // Open: plain, no animated opacity - nothing can leave the tiles faded out. Only the fold-away fades.
  return <Animated.View style={open ? undefined : style}>{children}</Animated.View>;
}

/** One app (or shortcut) in an opening drawer: fades in from the top after its row's turn.  */
function RowFade({ row, animate, children }: { row: number; animate: boolean; children: React.ReactNode }) {
  const progress = useSharedValue(animate ? 0 : 1);
  useEffect(() => {
    if (!animate) return;
    progress.value = withDelay(row * ROW_STAGGER_MS, withTiming(1, { duration: ROW_FADE_MS, easing: Easing.out(Easing.quad) }));
  }, [animate, row, progress]);
  const style = useAnimatedStyle(() => ({ opacity: progress.value, transform: [{ translateY: (progress.value - 1) * ROW_DROP }] }));
  // Coming back from an app: no tile is left part-way through fading in.
  useOnReturn(() => {
    progress.value = 1;
  });
  // Always the same wrapper (even once the opening is over), so the tiles inside are never remounted.
  return <Animated.View style={animate ? style : undefined}>{children}</Animated.View>;
}

/** Tiles mounted at once when a drawer opens, then per frame after that. */
const FIRST_BATCH = 15;
const NEXT_BATCH = 10;

/** How many of `total` to mount: grows batch by batch, a frame apart, while `active`. */
function useProgressiveCount(total: number, active: boolean): number {
  const [count, setCount] = useState(() => (active ? Math.min(total, FIRST_BATCH) : 0));
  const countRef = useRef(count);
  const wasActive = useRef(active);
  useEffect(() => {
    countRef.current = count;
  }, [count]);
  useEffect(() => {
    const freshOpen = active && !wasActive.current;
    wasActive.current = active;
    // Closing: keep what's mounted so the grid folds away intact.
    if (!active) return;
    // A fresh open batches again from the start; already open and the list just changed
    // (an app added or dropped in): carry on, never unmount tiles that are showing.
    let shown = freshOpen ? Math.min(total, FIRST_BATCH) : Math.min(total, Math.max(FIRST_BATCH, countRef.current));
    setCount(shown);
    let frame = 0;
    const step = () => {
      if (shown >= total) return;
      shown = Math.min(total, shown + NEXT_BATCH);
      setCount(shown);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [total, active]);
  return count;
}

/**
 * One app tile in a drawer or the pinned row. Tap to open; hold for its sheet;
 * hold and move to drag it (see useAppDragGesture). While a tile is dragged
 * over this one, it's outlined in the accent: letting go puts the dragged one
 * here.
 */
const TileCell = memo(function TileCell({
  app,
  cell,
  source,
  targetId,
}: {
  app: InstalledApp;
  cell: number;
  source: DragSource;
  /** Drop-target id: `cell:<drawer>:<pkg>` or `pinned:<pkg>`. */
  targetId: string;
}) {
  const colors = useColors();
  const settings = useTilesStore((state) => state.tileSettings[app.packageName] ?? DEFAULT_TILE_SETTINGS);
  const iconUri = useResolvedAppIcon(app.packageName, app.iconUri);
  const hasNotification = useHasNotification(app.packageName);
  const minutes = useAppUsageMinutes(app.packageName);
  const { launchApp } = useAppActions(app.packageName);
  const shortcuts = useAppShortcuts(settings.wide ? app.packageName : null);
  const lifted = useDragStore((state) => state.drag?.pkg === app.packageName);
  const targeted = useDragStore((state) => state.hover === targetId && state.drag?.pkg !== app.packageName);
  const bounceStyle = useBounceStyle(`app:${app.packageName}`);
  // The tile's view: dropped on (drag), launched from (open animation), collapsed into (close animation).
  const viewRef = useRef<View | null>(null);
  const setView = useCallback(
    (view: View | null) => {
      registerDropTarget(targetId, view, 1);
      registerAppTile(app.packageName, view, viewRef.current);
      viewRef.current = view;
    },
    [targetId, app.packageName],
  );

  const chips = useMemo<TileChip[] | undefined>(
    () =>
      settings.wide
        ? shortcuts
            .filter((s) => s.isEnabled)
            .slice(0, 2)
            .map((s) => ({
              key: s.id,
              label: s.shortLabel,
              onPress: () => void launchShortcut(app.packageName, s.id),
            }))
        : undefined,
    [settings.wide, shortcuts, app.packageName],
  );

  const width = settings.wide ? cell * 2 : cell;
  const tileHeight = (cell - 2 * CELL_PAD) * TILE_HEIGHT_RATIO;
  const gesture = useAppDragGesture({
    pkg: app.packageName,
    label: app.label,
    iconUri,
    source,
    width: width - 2 * CELL_PAD,
    height: tileHeight,
    inset: CELL_PAD,
  });

  return (
    <GestureDetector gesture={gesture}>
      {/* A real native view (not flattened): the gesture attaches to it and it's measured as a drop target. */}
      <Animated.View ref={setView} collapsable={false} style={[{ width, padding: CELL_PAD }, lifted && styles.lifted, bounceStyle]}>
        <AppTile
          label={app.label}
          iconUri={iconUri}
          caption={formatDurationMinutes(minutes) || undefined}
          hasNotification={hasNotification}
          onPress={() => launchApp(viewRef.current, iconUri)}
          tileStyle={settings.style}
          seed={app.packageName}
          size={tileHeight}
          wide={settings.wide}
          chips={chips}
        />
        {targeted ? <View pointerEvents="none" style={[styles.dropTarget, { borderColor: colors.accent }]} /> : null}
      </Animated.View>
    </GestureDetector>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
  },
  spacer: {
    flex: 1,
    minHeight: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 54,
    paddingHorizontal: 12,
    borderRadius: 27,
  },
  glyph: {
    width: 30,
  },
  name: {
    flexShrink: 1,
    fontSize: 30,
    letterSpacing: -0.4,
    includeFontPadding: false,
  },
  dash: {
    width: 20,
    height: 5,
    borderRadius: 3,
    marginLeft: 12,
    marginTop: 4,
  },
  headerFill: {
    flex: 1,
  },
  usage: {
    fontSize: 12,
    marginLeft: 8,
  },
  collapse: {
    overflow: 'hidden',
  },
  collapseContent: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingVertical: 4,
    marginTop: 6,
    marginBottom: 10,
  },
  pinned: {
    marginTop: 8,
  },
  widgets: {
    overflow: 'hidden',
  },
  frost: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -28,
  },
  veil: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: VEIL_GLOW_HEIGHT,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
  },
  strip: { position: 'absolute', left: 0, right: 0 },
  tray: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  trayHandle: {
    position: 'absolute',
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  lifted: {
    opacity: 0.3,
  },
  dropTarget: {
    position: 'absolute',
    top: CELL_PAD - 2,
    left: CELL_PAD - 2,
    right: CELL_PAD - 2,
    bottom: CELL_PAD - 2,
    borderRadius: 16,
    borderWidth: 2,
  },
  addTile: {
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    paddingHorizontal: 12,
    gap: 10,
    alignItems: 'flex-start',
  },
  emptyTitle: {
    fontSize: 30,
  },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
  },
  emptyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    paddingHorizontal: 20,
    borderRadius: 23,
    marginTop: 6,
  },
  emptyButtonLabel: {
    fontSize: 15,
  },
});
