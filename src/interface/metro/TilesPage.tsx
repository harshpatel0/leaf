import { Pencil, Plus, X } from 'lucide-react-native';
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pullGate } from '@/assistant/PullDownInvoke';
import { renderPinnedCard } from '@/components/pinned/registry';
import { AppPickerSheet } from '@/components/tiles/AppPickerSheet';
import { DrawerEditorSheet } from '@/components/tiles/DrawerEditorSheet';
import { ShelfOverlays, toggleFolder } from '@/components/tiles/ShelfTiles';
import { DEFAULT_DRAWER_ICON, DRAWER_ICONS } from '@/consts/drawerIcons';
import { BOTTOM_BAR_SPACE, PAGE_GUTTER } from '@/consts/layout';
import { PageId } from '@/consts/pages';
import { homeScroll } from '@/data/homeMotion';
import type { InstalledApp } from '@/data/installedAppsStore';
import { useCurrentMedia, useLivePolling, useVisibleLive } from '@/data/liveStore';
import { messagesVeil } from '@/data/messagesStore';
import { isShelfItem, isShortcutKey, LIVE_CARD_ID, shelfKey, usePinnedStore, useShortcutRefsStore, type PinnedFolder } from '@/data/pinnedStore';
import { trayProgress } from '@/data/pinnedStripStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { openFolderEditor, useShelfStore } from '@/data/shelfUiStore';
import { useTilesSheetStore } from '@/data/tilesSheetStore';
import { useTilesStore, type Drawer } from '@/data/tilesStore';
import { useUiStore } from '@/data/uiStore';
import { useTotalUsageMinutes } from '@/data/usageStore';
import { registerDropTarget, useDragStore, type DragSource } from '@/drag/dragStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily, useHeadingStyle } from '@/hooks/useFontFamily';
import { useAnyHasNotification } from '@/hooks/usePackagesWithNotifications';
import { usePageTextShadow } from '@/hooks/usePageTextShadow';
import { useProgressiveCount } from '@/hooks/useProgressiveCount';
import { useVisibleApps } from '@/hooks/useVisibleApps';
import { GlanceTile } from '@/interface/metro/GlanceTile';
import { PAGE_TOP, unitFor } from '@/interface/metro/grid';
import { Mosaic, type MosaicItem } from '@/interface/metro/Mosaic';
import { PinnedTray, usePinnedTray } from '@/interface/metro/PinnedTray';
import { useMetroStore, useTileSizes } from '@/interface/metro/store';
import { holdTurns, useTileFeedSync, useTileTurns } from '@/interface/metro/tileFeed';
import { TileLayer } from '@/interface/metro/tileLayer';
import { TileOptions } from '@/interface/metro/TileOptions';
import { AppLiveTile, CardLiveTile, FolderLiveTile, MediaLiveTile, NowLiveTile, ShortcutLiveTile } from '@/interface/metro/tiles';
import { useGlancePull } from '@/interface/metro/useGlancePull';
import { WIDGETS } from '@/root/registry';
import { LockTapArea } from '@/ui/LockTapArea';
import { formatDurationMinutes } from '@/utils/formatDuration';

/** Whether Tiles is scrolled to its top, for Leaf Assistant's pull-down. */
const atTop = pullGate.atTop[PageId.Tiles];
const MAX_NOW = 3;
const PINNED: DragSource = { kind: 'pinned' };

/**
 * Tiles, the Metro way: At a Glance and pinned cards together at the top, then pinned apps as a mosaic of live
 * tiles (or in a tray you swipe up), then the drawers, big light names over mosaics of their own, always open or opened by a tap. Swipe down from the top for At a Glance, as in Ratio.
 */
export function MetroTilesPage() {
  const drawers = useTilesStore((state) => state.drawers);
  const useDrawers = useUiStore((state) => state.useDrawers);
  const onTiles = useUiStore((state) => state.settledPage === PageId.Tiles);
  const columns = useMetroStore((state) => state.columns);
  const liveTiles = useMetroStore((state) => state.liveTiles);
  const glance = useUiStore((state) => state.messageStrip);
  const holding = useDragStore((state) => state.holding || state.drag !== null);
  const appsByPackage = useAppsByPackage();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const gridWidth = width - 2 * PAGE_GUTTER;

  useTileFeedSync();
  useTileTurns(onTiles && liveTiles);
  const hasShelf = usePinnedStore((state) => state.items.some(isShelfItem));
  // Without drawers the pinned tiles are the page, so they stay on it (as in Ratio).
  const inTray = useMetroStore((state) => state.pinnedPlace === 'tray') && useDrawers && hasShelf;
  // Ratio's own pinned tray: nothing here may stay folded away by it.
  useEffect(() => {
    trayProgress.value = 0;
    homeScroll.value = 0;
    atTop.value = 1;
  }, []);

  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const onScroll = useAnimatedScrollHandler((e) => {
    homeScroll.value = e.contentOffset.y;
    atTop.value = e.contentOffset.y <= 1 ? 1 : 0;
  });
  const sectionY = useRef(new Map<string, number>());
  const toggle = useCallback(
    (id: string) => {
      const opening = !useTilesStore.getState().openDrawerIds.includes(id);
      useTilesStore.getState().toggleDrawer(id);
      if (!opening) return;
      // Once its tiles have taken their place, bring the drawer's name near the top.
      setTimeout(() => {
        const y = sectionY.current.get(id);
        if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true });
      }, 60);
    },
    [scrollRef],
  );
  const swipe = useGlancePull();
  const tray = usePinnedTray(inTray, swipe.native);
  const pan = useMemo(() => Gesture.Simultaneous(swipe.pan, tray.pull), [swipe.pan, tray.pull]);

  // A tile held or dragged: Leaf Assistant's pull-down stands aside.
  useEffect(() => {
    pullGate.blocked.value = holding || tray.open ? 1 : 0;
    return () => {
      pullGate.blocked.value = 0;
    };
  }, [holding, tray.open]);

  // At a Glance coming down pushes the tiles on down ahead of it, on its own animation.
  const pushStyle = useAnimatedStyle(() => {
    const p = Math.max(0, messagesVeil.progress.value + messagesVeil.drag.value / height);
    return { opacity: 1 - Math.min(1, p * 1.2), transform: [{ translateY: p * height * 0.45 - messagesVeil.lift.value }] };
  });

  return (
    <View style={styles.fill}>
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.fill, pushStyle]}>
          <GestureDetector gesture={swipe.native}>
            <Animated.ScrollView
              ref={scrollRef}
              onScroll={onScroll}
              scrollEventThrottle={16}
              onScrollBeginDrag={() => holdTurns(true)}
              onScrollEndDrag={() => holdTurns(false)}
              onMomentumScrollBegin={() => holdTurns(true)}
              onMomentumScrollEnd={() => holdTurns(false)}
              onLayout={(e) => tray.onViewport(e.nativeEvent.layout.height)}
              onContentSizeChange={(_w, h) => tray.onContent(h)}
              scrollEnabled={!holding}
              showsVerticalScrollIndicator={false}
              style={{ marginTop: insets.top + PAGE_TOP }}
              contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + BOTTOM_BAR_SPACE + 36 }]}
            >
              <View style={styles.info}>
                {glance ? <GlanceTile width={gridWidth} height={unitFor(gridWidth, Math.min(columns, 4))} /> : null}
                <PinnedMosaic show="cards" appsByPackage={appsByPackage} width={gridWidth} columns={columns} />
              </View>
              {inTray ? null : <PinnedMosaic show="shelf" appsByPackage={appsByPackage} width={gridWidth} columns={columns} />}
              {useDrawers
                ? drawers.map((drawer, index) => (
                    <View key={drawer.id} onLayout={(e: LayoutChangeEvent) => sectionY.current.set(drawer.id, e.nativeEvent.layout.y)}>
                      <DrawerSection drawer={drawer} index={index} appsByPackage={appsByPackage} width={gridWidth} columns={columns} onToggle={toggle} />
                    </View>
                  ))
                : null}
              {useDrawers && drawers.length === 0 ? <NoDrawers /> : null}
              <LockTapArea style={styles.spacer} />
            </Animated.ScrollView>
          </GestureDetector>
        </Animated.View>
      </GestureDetector>

      {inTray ? (
        <PinnedTray tray={tray} holding={holding}>
          <PinnedMosaic show="shelf" appsByPackage={appsByPackage} width={gridWidth} columns={columns} />
        </PinnedTray>
      ) : null}

      <DrawerEditorSheet />
      <AppPickerSheet />
      <ShelfOverlays TileOptions={TileOptions} />
    </View>
  );
}

/** Launchable, visible apps by package: tiles skip anything uninstalled or hidden. */
function useAppsByPackage(): Map<string, InstalledApp> {
  const apps = useVisibleApps();
  return useMemo(() => new Map(apps.map((app) => [app.packageName, app])), [apps]);
}

interface GridProps {
  appsByPackage: Map<string, InstalledApp>;
  width: number;
  columns: number;
}

/** What's pinned, in two grids kept apart: `cards` (with what's happening now), and the `shelf` of apps, shortcuts and folders. */
function PinnedMosaic({ show, appsByPackage, width, columns }: GridProps & { show: 'cards' | 'shelf' }) {
  const items = usePinnedStore((state) => state.items);
  const cards = useRootStore((state) => state.cards);
  const disabled = useRootStore((state) => state.disabledWidgets);
  const showLive = useUiStore((state) => state.autoPinLive) || items.some((item) => item.kind === 'card' && item.cardId === LIVE_CARD_ID);
  const live = useVisibleLive();
  // Shown in At a Glance instead, when that's on for them.
  const inGlance = useUiStore((state) => state.messageStrip && state.liveInGlance);
  const now = showLive && !inGlance && show !== 'shelf' ? live.slice(0, MAX_NOW) : [];
  const media = useCurrentMedia();
  const sizeOf = useTileSizes();
  const refs = useShortcutRefsStore((state) => state.refs);
  const openFolderId = useShelfStore((state) => state.openFolderId);
  const fullFolder = useUiStore((state) => state.folderOpen === 'full');
  useLivePolling(now.length > 0);

  const pinnedCards = (show === 'shelf' ? [] : items).flatMap((item): RootCard[] => {
    const card = item.kind === 'card' ? cards.find((c) => c.id === item.cardId) : undefined;
    return card && !card.deactivated && !disabled.includes(card.type) ? [card] : [];
  });
  /** Cards that draw themselves pinned (a running timer, a departures board, an Android widget) keep doing so. */
  const own = pinnedCards.filter((card) => WIDGETS[card.type].Pinned);

  /** An app or shortcut tile, on the grid itself or in an open folder. */
  const memberTile = (key: string, targetId: string): MosaicItem[] => {
    const place = { source: PINNED, targetId };
    if (isShortcutKey(key)) {
      const ref = refs[key];
      return ref ? [{ key: targetId, size: sizeOf(key), render: (box) => <ShortcutLiveTile shortcut={ref} {...place} {...box} /> }] : [];
    }
    const app = appsByPackage.get(key);
    return app ? [{ key: targetId, size: sizeOf(key), render: (box) => <AppLiveTile app={app} {...place} {...box} /> }] : [];
  };
  const open = items.find((item): item is PinnedFolder => item.kind === 'folder' && item.id === openFolderId);
  const members = (folder: PinnedFolder) => folder.packageNames.flatMap((key) => memberTile(key, `member:${key}`));
  // "Fill the pinned area": the folder has the grid to itself.
  if (open && fullFolder && show !== 'cards') return <OpenFolder folder={open} tiles={members(open)} width={width} columns={columns} />;

  const tiles: MosaicItem[] = [
    ...now.map((item): MosaicItem => ({ key: `live:${item.key}`, size: 'wide', render: (box) => <NowLiveTile item={item} {...box} /> })),
    ...pinnedCards
      .filter((card) => !own.includes(card))
      .map(
        (card): MosaicItem => ({
          key: `card:${card.id}`,
          size: card.type === 'media' && media ? 'medium' : 'wide',
          render: (box) => (card.type === 'media' && media ? <MediaLiveTile session={media} cardId={card.id} {...box} /> : <CardLiveTile card={card} {...box} />),
        }),
      ),
    ...(show === 'cards' ? [] : items).flatMap((item): MosaicItem[] => {
      const key = shelfKey(item);
      const place = { source: PINNED, targetId: `pinned:${key}` };
      if (item.kind === 'app') {
        const app = appsByPackage.get(item.packageName);
        return app ? [{ key, size: sizeOf(key), render: (box) => <AppLiveTile app={app} {...place} {...box} /> }] : [];
      }
      if (item.kind === 'shortcut') return [{ key, size: sizeOf(key), render: (box) => <ShortcutLiveTile shortcut={item} {...place} {...box} /> }];
      if (item.kind === 'folder') {
        // Inline: its tiles follow it, and the rest pack in around them.
        return [
          { key, size: sizeOf(key), render: (box) => <FolderLiveTile folder={item} source={PINNED} {...box} /> },
          ...(item === open ? members(item) : []),
        ];
      }
      return [];
    }),
  ];
  if (own.length === 0 && tiles.length === 0) return null;

  return (
    <View style={show === 'shelf' ? styles.pinned : styles.cards}>
      {own.map((card) => (
        <View key={card.id} style={styles.strip}>{renderPinnedCard(card.id, card.id)}</View>
      ))}
      <Mosaic items={tiles} width={width} columns={columns} />
    </View>
  );
}

/** A folder with the grid to itself: its name, then its tiles. Hold and drag to rearrange; dropped on empty space, a tile goes last. */
function OpenFolder({ folder, tiles, width, columns }: { folder: PinnedFolder; tiles: MosaicItem[]; width: number; columns: number }) {
  const colors = useColors();
  const heading = useHeadingStyle();
  const shadow = usePageTextShadow();
  const layer = useContext(TileLayer);
  const setView = useCallback(
    (view: View | null) => registerDropTarget(`folder:${folder.id}`, layer ? view : null, layer?.group ?? 0),
    [folder.id, layer],
  );
  return (
    <View ref={setView} collapsable={false} style={styles.pinned}>
      <View style={styles.drawer}>
        <Text style={[styles.name, shadow, { color: colors.onPage }, heading]} numberOfLines={1}>
          {folder.name}
        </Text>
        <Pressable accessibilityLabel="Edit folder" hitSlop={12} onPress={() => openFolderEditor(folder.id)}>
          <Pencil size={20} color={colors.onPage} strokeWidth={1.5} />
        </Pressable>
        <Pressable accessibilityLabel="Close folder" hitSlop={12} style={styles.close} onPress={() => toggleFolder(folder.id, 0)}>
          <X size={26} color={colors.onPage} strokeWidth={1.5} />
        </Pressable>
      </View>
      <Mosaic items={tiles} width={width} columns={columns} />
    </View>
  );
}

const DrawerSection = memo(function DrawerSection({
  drawer,
  index,
  appsByPackage,
  width,
  columns,
  onToggle,
}: GridProps & { drawer: Drawer; index: number; onToggle: (id: string) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const heading = useHeadingStyle();
  const shadow = usePageTextShadow();
  const alwaysOpen = useMetroStore((state) => state.drawersOpen);
  const tapped = useTilesStore((state) => state.openDrawerIds.includes(drawer.id));
  const isOpen = alwaysOpen || tapped;
  const usage = formatDurationMinutes(useTotalUsageMinutes(drawer.packageNames));
  const hasNotification = useAnyHasNotification(drawer.packageNames);
  const refs = useShortcutRefsStore((state) => state.refs);
  const sizeOf = useTileSizes();
  const Glyph = DRAWER_ICONS[drawer.iconKey] ?? DRAWER_ICONS[DEFAULT_DRAWER_ICON];
  const targeted = useDragStore(
    (state) => state.hover === `drawer:${drawer.id}` || state.hover === `add:${drawer.id}` || !!state.hover?.startsWith(`cell:${drawer.id}:`),
  );
  const source = useMemo((): DragSource => ({ kind: 'drawer', drawerId: drawer.id }), [drawer.id]);

  const tiles = drawer.packageNames.flatMap((key): MosaicItem[] => {
    const place = { source, targetId: `cell:${drawer.id}:${key}` };
    if (isShortcutKey(key)) {
      const ref = refs[key];
      return ref ? [{ key, size: sizeOf(key), render: (box) => <ShortcutLiveTile shortcut={ref} {...place} {...box} /> }] : [];
    }
    const app = appsByPackage.get(key);
    return app ? [{ key, size: sizeOf(key), render: (box) => <AppLiveTile app={app} {...place} {...box} /> }] : [];
  });
  tiles.push({ key: 'add', size: 'small', render: (box) => <AddTile drawerId={drawer.id} width={box.width} height={box.height} /> });
  // Big drawers open over a few frames; the mosaic holds its full height meanwhile.
  // Drawers further down wait their turn, so a page of open ones doesn't all mount in the first frame.
  const [ready, setReady] = useState(index < 2);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), index * 120);
    return () => clearTimeout(timer);
  }, [index]);
  const mounted = useProgressiveCount(tiles.length, isOpen && ready);
  // Always open, the lit symbol would say nothing: it's kept for news and drops.
  const lit = targeted || hasNotification || (isOpen && !alwaysOpen);

  return (
    // The whole drawer (name and tiles) is a drop target: dropped here, a tile joins it.
    <View ref={(view) => registerDropTarget(`drawer:${drawer.id}`, view, 0)} collapsable={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
        onPress={alwaysOpen ? undefined : () => onToggle(drawer.id)}
        onLongPress={() => useTilesSheetStore.getState().openEditor(drawer.id)}
        delayLongPress={380}
        style={({ pressed }) => [styles.drawer, pressed && !alwaysOpen && styles.pressed]}
      >
        <View style={[styles.glyph, { backgroundColor: lit ? colors.accent : colors.tile }]}>
          <Glyph size={20} color={lit ? colors.accentInk : colors.onPage} strokeWidth={2} />
        </View>
        <Text style={[styles.name, shadow, { color: targeted ? colors.accent : colors.onPage }, heading]} numberOfLines={1}>
          {drawer.name}
        </Text>
        {usage ? <Text style={[styles.usage, shadow, { color: colors.onPageMuted, fontFamily: fonts.regular }]}>{usage}</Text> : null}
      </Pressable>
      {isOpen ? (
        <View style={styles.open}>
          <Mosaic items={tiles} width={width} columns={columns} mounted={mounted} />
        </View>
      ) : null}
    </View>
  );
});

function AddTile({ drawerId, width, height }: { drawerId: string; width: number; height: number }) {
  const colors = useColors();
  const targeted = useDragStore((state) => state.hover === `add:${drawerId}`);
  return (
    <View ref={(view) => registerDropTarget(`add:${drawerId}`, view, 1)} collapsable={false}>
      <Pressable
        accessibilityLabel="Add apps"
        onPress={() => useTilesSheetStore.getState().openPicker(drawerId)}
        style={({ pressed }) => [
          styles.add,
          { width, height, borderColor: targeted ? colors.accent : colors.onPageFaint },
          pressed && { backgroundColor: colors.tilePressed },
        ]}
      >
        <Plus size={26} color={targeted ? colors.accent : colors.onPage} strokeWidth={1.5} />
      </Pressable>
    </View>
  );
}

function NoDrawers() {
  const colors = useColors();
  const fonts = useFontFamily();
  const heading = useHeadingStyle();
  const shadow = usePageTextShadow();
  return (
    <View style={styles.empty}>
      <Text style={[styles.name, shadow, { color: colors.onPage }, heading]}>No drawers yet</Text>
      <Text style={[styles.emptyText, shadow, { color: colors.onPageMuted, fontFamily: fonts.regular }]}>
        Drag an app here from the apps page to pin it.
      </Text>
      <Pressable
        onPress={() => useTilesSheetStore.getState().openEditor(null)}
        style={({ pressed }) => [styles.emptyButton, { borderColor: colors.onPage }, pressed && { backgroundColor: colors.tilePressed }]}
      >
        <Text style={[styles.emptyLabel, shadow, { color: colors.onPage, fontFamily: fonts.semibold }]}>new drawer</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: PAGE_GUTTER,
    paddingTop: 6,
  },
  spacer: {
    flex: 1,
    minHeight: 24,
  },
  /** At a Glance and pinned cards: a group of their own, clear of the apps below. */
  info: {
    marginBottom: 20,
  },
  cards: {
    gap: 8,
  },
  pinned: {
    gap: 8,
    marginBottom: 14,
  },
  /** Pinned strips leave a tile's padding at their sides for Ratio's grid: line them up with this one. */
  strip: {
    marginHorizontal: -4,
  },
  close: {
    marginLeft: 8,
  },
  drawer: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 60,
    gap: 12,
  },
  pressed: {
    opacity: 0.6,
  },
  glyph: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    flex: 1,
    fontSize: 34,
    includeFontPadding: false,
  },
  usage: {
    fontSize: 13,
  },
  open: {
    marginTop: 6,
    marginBottom: 18,
  },
  add: {
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    gap: 10,
    paddingTop: 12,
    alignItems: 'flex-start',
  },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
  },
  emptyButton: {
    borderWidth: 2,
    paddingHorizontal: 18,
    paddingVertical: 9,
    marginTop: 4,
  },
  emptyLabel: {
    fontSize: 15,
  },
});
