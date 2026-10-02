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
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageId } from '@/consts/pages';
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
import { useTilesSheetStore } from '@/data/tilesSheetStore';
import { DEFAULT_TILE_SETTINGS, useTilesStore, type Drawer } from '@/data/tilesStore';
import { useUiStore, type DrawerHorizontal } from '@/data/uiStore';
import { registerDropTarget, useDragStore, type DragSource } from '@/drag/dragStore';
import { runGestureAction } from '@/data/gestureActions';
import { useGestureStore, type GestureAction } from '@/data/gestureStore';
import { isBlankSpot, registerBusyArea } from '@/data/busyAreas';
import { useBlankTaps } from '@/hooks/useBlankTaps';
import { useAppDragGesture } from '@/drag/useAppDragGesture';
import { useBounceStyle } from '@/launch/bounce';
import { registerAppTile } from '@/launch/launchStore';
import { useAppUsageMinutes, useTotalUsageMinutes } from '@/data/usageStore';
import { useAppActions } from '@/hooks/useAppActions';
import { useAppShortcuts } from '@/hooks/useAppShortcuts';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { usePageTextShadow } from '@/hooks/usePageTextShadow';
import { useAnyHasNotification, useHasNotification } from '@/hooks/usePackagesWithNotifications';
import { useResolvedAppIcon } from '@/hooks/useResolvedAppIcon';
import { launchShortcut } from '@/native/shortcuts';
import { AppTile, TILE_HEIGHT_RATIO, type TileChip } from '@/ui/AppTile';
import { LockTapArea } from '@/ui/LockTapArea';
import { BlurActiveContext, SurfaceFill } from '@/ui/Surface';
import { formatDurationMinutes } from '@/utils/formatDuration';
import { GrowInX } from '@/ui/micro';
import { trayProgress, useStickyStripSpace } from '@/data/pinnedStripStore';
import { getHapticsCapabilities, haptics } from '@/utils/haptics';

const COLUMNS = 5;
const CELL_PAD = 4;
const PINNED_SOURCE: DragSource = { kind: 'pinned' };

/** A drawer holds apps, and shortcut tiles moved into it. */
type DrawerMember = { kind: 'app'; key: string; app: InstalledApp } | { kind: 'shortcut'; key: string; ref: ShortcutRef };
/** Dragging the handle this far brings the tucked-away pinned tiles fully up (or puts them away). */
const TRAY_REVEAL = 140;
/** Past this share of the way (or a flick), letting go finishes opening / closing. */
const TRAY_COMMIT = 0.35;
const TRAY_FLICK = 500;
/** The handle's touch area (taller than the grip you see) and how far above the tray's top it sits once it's up. */
const HANDLE_ZONE = 44;
const HANDLE_LIFT = 22;
/** A drag starting this close to the handle's centre (across, above, below - px) is the handle's. */
const HANDLE_REACH_X = 100;
const HANDLE_REACH_UP = 40;
const HANDLE_REACH_DOWN = 20;
/** A swipe held this long (without lifting) counts as "and hold"; a plain swipe has to travel at least MIN_SWIPE_DISTANCE. */
const HOLD_MS = 420;
const MIN_SWIPE_DISTANCE = 40;
/** The tray's frost rises with it and stays while it's up. */
const VEIL_APPEAR_MS = 300;
/** Folded away, the pinned cards leave this much at the top (the veil's peeking edge). */
const FREED_TOP_KEEP = 18;
/** Frosted room above the tray's tiles. */
const TRAY_TOP_ROOM = 4;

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
  const trayModeRef = useRef(trayMode);
  const [trayHeight, setTrayHeight] = useState(0);

  /**
   * The frost behind the tray: rises with it and stays while it's up.
   * 1 = following the tray, 0 = off.
   */
  const veilFade = useSharedValue(0);

  const setTray = useCallback(
    (open: boolean) => {
      const wasOpen = trayOpenRef.current;
      tray.value = withTiming(open ? 1 : 0, { duration: open ? VEIL_APPEAR_MS : 240 }, (finished) => {
        if (!finished) return;
        // Up: the frost stays behind the tiles. Fully tucked away: its blur can rest.
        if (!open) {
          // Fully tucked away: the veil's blur can rest.
          runOnJS(setVeilLive)(false);
        }
      });
      // Opening from tucked away: the frost comes up with it (already there mid-drag).
      if (open && !wasOpen) {
        veilFade.value = 1;
        setVeilLive(true);
      }
      if (open !== trayOpenRef.current) haptics.tick();
      trayOpenRef.current = open;
      setTrayOpen(open);
    },
    [tray, veilFade],
  );

  // Coming back to Leaf (or the page remounting) after a long time away - say from opening an app
  // off the tray: the shelf's state is split between the shared progress (what's drawn) and this
  // component's own flags, and either can be the one that got reset. If either says it was up, it
  // was up: put both back, so no swipe down and up is needed to wake it.
  useEffect(() => {
    const restore = () => {
      if (!trayModeRef.current) return;
      const wasUp = trayOpenRef.current || tray.value > 0.5;
      if (!wasUp) return;
      cancelAnimation(tray);
      tray.value = 1;
      veilFade.value = 1;
      setVeilLive(true);
      trayOpenRef.current = true;
      setTrayOpen(true);
    };
    restore();
    let retries: ReturnType<typeof setTimeout>[] = [];
    const sub = AppState.addEventListener('change', (state) => {
      retries.forEach(clearTimeout);
      retries = [];
      if (state !== 'active') return;
      restore();
      // The first write can land while the UI thread is still waking: say it again a moment later.
      retries = [setTimeout(restore, 120), setTimeout(restore, 450)];
    });
    return () => {
      retries.forEach(clearTimeout);
      sub.remove();
    };
  }, [tray, veilFade]);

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

  // Arriving on Tiles from another page brings the tucked-away tiles up by themselves. Coming home from
  // an app doesn't change the page, so it leaves the tray as it was (the restore above).
  useEffect(
    () =>
      useUiStore.subscribe((state, prev) => {
        if (state.settledPage === prev.settledPage || state.settledPage !== PageId.Tiles) return;
        if (trayModeRef.current && !trayOpenRef.current) setTray(true);
      }),
    [setTray],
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

  const cell = (width - 2 * (PAGE_GUTTER - CELL_PAD)) / COLUMNS;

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

  // --- swipes. One pan over the page: it drives the pinned tray when it starts on the tray's handle, and otherwise does the
  // user's own swipes (Settings -> Gestures) - but only from a blank spot (see busyAreas), so anything that handles touches
  // itself (tiles, drawers, cards) keeps them.
  const scroll = useMemo(() => Gesture.Native(), []);
  const togglePinned = useCallback(() => {
    if (!trayModeRef.current) return;
    reconcileTray();
    setTray(!trayOpenRef.current);
  }, [reconcileTray, setTray]);
  const togglePinnedRef = useRef(togglePinned);
  useEffect(() => {
    togglePinnedRef.current = togglePinned;
  }, [togglePinned]);
  // Where the handle is on screen right now (it rides up with the tray), for deciding whether a touch began on it.
  const handleHit = useRef<(x: number, y: number) => boolean>(() => false);
  useEffect(() => {
    handleHit.current = (x, y) => {
      if (!trayModeRef.current) return false;
      const centreY = height - (insets.bottom + BOTTOM_BAR_SPACE + 6) - tray.value * (trayHeight + HANDLE_LIFT);
      return Math.abs(x - width / 2) <= HANDLE_REACH_X && y >= centreY - HANDLE_REACH_UP && y <= centreY + HANDLE_REACH_DOWN;
    };
  }, [height, width, insets.bottom, trayHeight, tray]);

  const swipe = useMemo(() => {
    let mode: 'handle' | 'user' = 'user';
    let driving = false;
    let blank = false;
    let touch = 0;
    let direction: 'up' | 'down' | null = null;
    let held = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let peekSnapshot: string[] | null = null;
    let scrollAtStart = 0;

    const clearTimer = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const endPeek = () => {
      if (!peekSnapshot) return;
      useTilesStore.getState().endPeekAllDrawers(peekSnapshot);
      peekSnapshot = null;
    };
    const scrolled = () => Math.abs(scrollY.current - scrollAtStart) > 8;
    const busy = () => {
      const dragState = useDragStore.getState();
      return dragState.holding || dragState.drag !== null;
    };
    const run = (action: GestureAction) => runGestureAction(action, () => togglePinnedRef.current());

    return Gesture.Pan()
      .runOnJS(true)
      .activeOffsetY([-12, 12])
      .failOffsetX([-20, 20])
      .simultaneousWithExternalGesture(scroll)
      .onBegin((e) => {
        touch += 1;
        const mine = touch;
        blank = false;
        scrollAtStart = scrollY.current;
        mode = handleHit.current(e.absoluteX, e.absoluteY) ? 'handle' : 'user';
        // Is this spot blank? Measured as the finger lands, so it's known well before the swipe is.
        if (mode === 'user') {
          void isBlankSpot(e.absoluteX, e.absoluteY).then((isBlank) => {
            if (mine === touch) blank = isBlank;
          });
        }
      })
      .onStart(() => {
        direction = null;
        held = false;
        driving = mode === 'handle' && !busy();
        if (!driving) return;
        reconcileTray();
        // Pulling it up: the frost rises with the finger. Always restored here - a quick swipe back up can land
        // while the last one's frost was still clearing (or its blur being switched off).
        if (!trayOpenRef.current && (veilFade.value !== 1 || !veilLiveRef.current)) {
          veilLiveRef.current = true;
          veilFade.value = 1;
          setVeilLive(true);
        }
      })
      .onUpdate((e) => {
        if (driving) {
          tray.value = Math.min(1, Math.max(0, (trayOpenRef.current ? 1 : 0) - e.translationY / TRAY_REVEAL));
          return;
        }
        // Which way it's going isn't known at activation (translation reads 0): the first movement decides.
        if (mode !== 'user' || direction || e.translationY === 0) return;
        direction = e.translationY < 0 ? 'up' : 'down';
        const hold = useGestureStore.getState().gestures[direction === 'up' ? 'swipeUpHold' : 'swipeDownHold'];
        if (hold === 'none') return;
        timer = setTimeout(() => {
          timer = null;
          if (!blank || busy() || scrolled()) return;
          held = true;
          if (hold === 'peekDrawers') {
            peekSnapshot = useTilesStore.getState().openDrawerIds;
            useTilesStore.getState().peekAllDrawers();
          } else {
            run(hold);
          }
          haptics.select();
        }, HOLD_MS);
      })
      .onEnd((e, success) => {
        clearTimer();
        if (driving) {
          driving = false;
          const opening = !trayOpenRef.current;
          const share = opening ? tray.value : 1 - tray.value;
          const flick = opening ? e.velocityY < -TRAY_FLICK : e.velocityY > TRAY_FLICK;
          const done = share > TRAY_COMMIT || flick;
          setTray(opening ? done : !done);
          return;
        }
        if (held) {
          endPeek();
          return;
        }
        if (!success || mode !== 'user' || !direction || !blank || busy() || scrolled()) return;
        const travelled = direction === 'up' ? -e.translationY : e.translationY;
        if (travelled < MIN_SWIPE_DISTANCE) return;
        run(useGestureStore.getState().gestures[direction === 'up' ? 'swipeUp' : 'swipeDown']);
      })
      .onFinalize(() => {
        clearTimer();
        endPeek();
        // Cancelled mid-drag: settle back where it was.
        if (driving) {
          driving = false;
          setTray(trayOpenRef.current);
        }
      });
  }, [reconcileTray, setTray, scroll, tray, veilFade]);

  const trayBottom = insets.bottom + BOTTOM_BAR_SPACE + 6;
  // Drawers move up by the tray's height, into the space the widgets left.
  const trayRoomStyle = useAnimatedStyle(() => ({ height: tray.value * (trayHeight + 8) }));
  // Sticky strip: as the tray tucks the pinned cards away, the room they leave at the top
  // opens up for the drawers, which the tray is pushing up. The scroll area slides up by it
  // and its content slides back down by the same: on screen only the top edge (where the
  // drawers get clipped) moves up. Slid on the GPU, not re-laid out.
  const freedTop = stickyStrip && stickySpace ? Math.max(0, stickySpace - FREED_TOP_KEEP) : 0;
  const drawersLiftStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -tray.value * freedTop }] }));
  // Middle and bottom: the content gives the whole lift back, staying where the tray's room puts it.
  // Top: nothing sits between the cards and the drawers to take up the freed space, so the content
  // keeps the lift and rides up with it - on the tray's own progress, so it animates with the swipe
  // (and follows the finger) instead of jumping.
  const stayShare = drawerVertical === 'top' ? 0 : 1;
  const contentCounterStyle = useAnimatedStyle(() => ({ transform: [{ translateY: tray.value * freedTop * stayShare }] }));
  // A blur rises from the bottom, fading in behind the tiles.
  const veilStyle = useAnimatedStyle(() => ({
    opacity: tray.value * veilFade.value,
    transform: [{ translateY: interpolate(tray.value, [0, 1], [60, 0]) }],
  }));
  // Tucked below the screen (behind the bar) until swiped up.
  const trayStyle = useAnimatedStyle(() => ({
    opacity: interpolate(tray.value, [0, 0.4, 1], [0, 0.8, 1]),
    transform: [{ translateY: (1 - tray.value) * (trayHeight + trayBottom) }],
  }));
  // The handle rides on the tray's top edge once it's up, so the same grip puts it away.
  const handleZoneStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -tray.value * (trayHeight + HANDLE_LIFT) }] }));
  const handleStyle = useAnimatedStyle(() => ({ opacity: interpolate(tray.value, [0, 1], [1, 0.5]) }));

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

  const isEmpty = useDrawers && drawers.length === 0;

  return (
    <View style={styles.container}>
      <GestureDetector gesture={swipe}>
        <View style={styles.container}>
          <Animated.View style={[styles.container, drawersLiftStyle]}>
          <GestureDetector gesture={scroll}>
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
                  paddingBottom: insets.bottom + BOTTOM_BAR_SPACE + 36,
                  paddingHorizontal: PAGE_GUTTER - CELL_PAD,
                },
              ]}
            >
              <Animated.View style={[styles.content, contentCounterStyle]}>
              {/* Pinned widgets always sit at the top of the screen. */}
              {/* With the tray tucking pinned tiles away, pulling it up folds these away card by card.
                  Sticky (Settings): the strip is drawn over every page instead, and the scroll starts below it. */}
              {stickyStrip ? null : (
                <View ref={(view) => registerBusyArea('widgets', view)} collapsable={false}>
                  {trayMode ? (
                    <TuckVeil progress={tray} reachUp={insets.top + 8}>
                      <PinnedWidgets fold={tray} />
                    </TuckVeil>
                  ) : (
                    <PinnedWidgets />
                  )}
                </View>
              )}
              {/* Drawer position (Settings): spacers above / below place the drawers top, middle or bottom. */}
              {!useDrawers || drawerVertical !== 'top' ? <BlankSpace togglePinned={togglePinned} /> : null}
              {isEmpty ? (
                <View style={styles.empty} ref={(view) => registerBusyArea('empty', view)} collapsable={false}>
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
              {useDrawers && drawerVertical !== 'bottom' ? <BlankSpace togglePinned={togglePinned} /> : null}
              {/* Pinned apps sit at the bottom, just above the bar - unless tucked away. */}
              {trayMode ? <Animated.View style={trayRoomStyle} /> : (
                <View style={styles.pinned} ref={(view) => registerBusyArea('pinned', view)} collapsable={false}>
                  <PinnedApps renderApp={renderPinnedApp} renderShortcut={renderPinnedShortcut} renderFolder={renderPinnedFolder} />
                </View>
              )}
              </Animated.View>
            </ScrollView>
          </GestureDetector>
          </Animated.View>

          {trayMode ? (
            <>
              <Animated.View
                pointerEvents="none"
                // Reaches well above the tiles, so they sit inside the frost with room on top.
                style={[styles.veil, { height: trayHeight + trayBottom + 28 + TRAY_TOP_ROOM }, veilStyle]}
              >
                <BlurActiveContext.Provider value={veilLive}>
                  <SurfaceFill material="card" borderRadius={28} />
                </BlurActiveContext.Provider>
              </Animated.View>
              <Animated.View
                style={[styles.tray, { bottom: trayBottom, paddingHorizontal: PAGE_GUTTER - CELL_PAD }, trayStyle]}
                pointerEvents={trayOpen ? 'box-none' : 'none'}
                onLayout={(e: LayoutChangeEvent) => setTrayHeight(e.nativeEvent.layout.height)}
              >
                <View ref={(view) => registerBusyArea('tray', view)} collapsable={false}>
                  <PinnedApps renderApp={renderPinnedApp} renderShortcut={renderPinnedShortcut} renderFolder={renderPinnedFolder} />
                </View>
              </Animated.View>
              {/* The pinned tiles' handle: a drag that starts on it (see the swipe above) pulls the tray; a tap toggles it. */}
              <Animated.View style={[styles.handleZone, { bottom: trayBottom - HANDLE_ZONE / 2 }, handleZoneStyle]}>
                <Pressable style={styles.handlePress} onPress={togglePinned}>
                  <Animated.View style={[styles.trayHandle, { backgroundColor: colors.onPageFaint }, handleStyle]} />
                </Pressable>
              </Animated.View>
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

/** A blank stretch of Tiles: where the user's tap and double tap (Settings -> Gestures) work. */
function BlankSpace({ togglePinned }: { togglePinned: () => void }) {
  const taps = useBlankTaps(togglePinned);
  return <LockTapArea style={styles.spacer} swipe={taps} />;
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
    if (!getHapticsCapabilities().hasRichHaptics) {
      haptics.tick();
      return;
    }
    const rows = Math.min(FADE_ROWS, Math.ceil(members.length / COLUMNS));
    for (let r = 0; r < rows; r += 1) clicks.current.push(setTimeout(() => haptics.faint(), r * ROW_STAGGER_MS));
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

  const usage = formatDurationMinutes(minutes);
  const source = useMemo(() => ({ kind: 'drawer', drawerId: drawer.id }) as const, [drawer.id]);

  return (
    // The whole drawer (name and grid) is a drop target: dropped here, a tile joins it.
    <View
      ref={(view) => {
        registerDropTarget(`drawer:${drawer.id}`, view, 0);
        registerBusyArea(`drawer:${drawer.id}`, view);
      }}
      collapsable={false}
    >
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
        <Text style={[styles.name, shadow, { color: targeted ? colors.accentText : colors.onPage, fontFamily: fonts.heavy }]} numberOfLines={1}>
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
        <View style={styles.grid}>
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
const ROW_STAGGER_MS = 50;
const ROW_FADE_MS = 170;
const ROW_DROP = 12;
/** A tile mounting this soon after its drawer opened is part of the opening (the rest of a big drawer mounts a few frames later). */
const OPENING_MS = 500;

/** A drawer's grid fades out this fast - its space appears and goes at once. */
const FADE_OUT_MS = 80;

/**
 * A drawer's grid opening and closing. Instant: the grid takes its place at its
 * full height on the very first frame (the drawers below move at once); only closing fades - no height animation to
 * wait on, no measuring pass. Closed, it unmounts.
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

  const style = useAnimatedStyle(() => ({ opacity: shown.value }));

  if (!present) return null;
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** One app (or shortcut) in an opening drawer: fades in from the top after its row's turn.  */
function RowFade({ row, animate, children }: { row: number; animate: boolean; children: React.ReactNode }) {
  const progress = useSharedValue(animate ? 0 : 1);
  useEffect(() => {
    if (!animate) return;
    progress.value = withDelay(row * ROW_STAGGER_MS, withTiming(1, { duration: ROW_FADE_MS, easing: Easing.out(Easing.quad) }));
  }, [animate, row, progress]);
  const style = useAnimatedStyle(() => ({ opacity: progress.value, transform: [{ translateY: (progress.value - 1) * ROW_DROP }] }));
  // Always the same wrapper (even once the opening is over), so the tiles inside are never remounted.
  return <Animated.View style={style}>{children}</Animated.View>;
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
  veil: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -28,
  },
  tray: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  handlePress: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  handleZone: {
    position: 'absolute',
    alignSelf: 'center',
    width: 160,
    height: HANDLE_ZONE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trayHandle: {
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
