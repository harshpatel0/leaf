import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { pullGate } from '@/assistant/PullDownInvoke';
import { PageId } from '@/consts/pages';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_BAR_SPACE, PAGE_GUTTER } from '@/consts/layout';
import { useInstalledAppsStore, type InstalledApp } from '@/data/installedAppsStore';
import { useDragStore } from '@/drag/dragStore';
import { useAppDragGesture } from '@/drag/useAppDragGesture';
import { useAppActions } from '@/hooks/useAppActions';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { usePageTextShadow } from '@/hooks/usePageTextShadow';
import { useHasNotification } from '@/hooks/usePackagesWithNotifications';
import { useResolvedAppIcon } from '@/hooks/useResolvedAppIcon';
import { useVisibleApps } from '@/hooks/useVisibleApps';
import { AppTile, AppTileSkeleton, TILE_HEIGHT_RATIO } from '@/ui/AppTile';
import { useStickyStripSpace } from '@/data/pinnedStripStore';
import { Bump } from '@/ui/micro';
import { SurfaceFill } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

const NUM_COLUMNS = 5;
const SKELETON_COUNT = 30;

type DrawerRow = { type: 'header'; letter: string } | { type: 'app'; app: InstalledApp } | { type: 'skeleton'; key: number };

/** '#' for anything that doesn't start with A–Z (digits, symbols, non-Latin scripts). */
function sectionLetter(label: string): string {
  const first = label.trim().charAt(0).toUpperCase();
  return first >= 'A' && first <= 'Z' ? first : '#';
}

/**
 * Drawer - the rightmost page: every visible app A–Z in 5-column tiles with
 * letter headers, plus a letter rail on the right edge to jump. Hold a tile
 * for its sheet; hold and drag to carry it over to Tiles (into a drawer, or
 * down to pin it).
 */
export function DrawerPage() {
  const apps = useVisibleApps();
  const hasLoaded = useInstalledAppsStore((state) => state.hasLoaded);
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlashListRef<DrawerRow>>(null);
  const { width } = useWindowDimensions();
  const stripSpace = useStickyStripSpace();
  const tileWidth = (width - 2 * (PAGE_GUTTER - CELL_PAD) - RAIL_WIDTH) / NUM_COLUMNS - 2 * CELL_PAD;
  // Held or dragging: the list holds still.
  const holding = useDragStore((state) => state.holding || state.drag !== null);

  const { rows, letterIndex } = useMemo(() => {
    if (!hasLoaded && apps.length === 0) {
      const skeletons: DrawerRow[] = Array.from({ length: SKELETON_COUNT }, (_, key) => ({ type: 'skeleton', key }));
      return { rows: skeletons, letterIndex: new Map<string, number>() };
    }

    const grouped = new Map<string, InstalledApp[]>();
    for (const app of apps) {
      const letter = sectionLetter(app.label);
      const bucket = grouped.get(letter);
      if (bucket) bucket.push(app);
      else grouped.set(letter, [app]);
    }

    const out: DrawerRow[] = [];
    const index = new Map<string, number>();
    const letters = [...grouped.keys()].sort((a, b) => (a === '#' ? -1 : b === '#' ? 1 : a.localeCompare(b)));
    for (const letter of letters) {
      index.set(letter, out.length);
      out.push({ type: 'header', letter });
      for (const app of grouped.get(letter)!) out.push({ type: 'app', app });
    }
    return { rows: out, letterIndex: index };
  }, [apps, hasLoaded]);

  const letters = useMemo(() => [...letterIndex.keys()], [letterIndex]);

  const jumpToLetter = useCallback(
    (letter: string) => {
      const index = letterIndex.get(letter);
      if (index !== undefined) listRef.current?.scrollToIndex({ index, animated: false });
    },
    [letterIndex],
  );

  const renderItem = useCallback(
    ({ item }: { item: DrawerRow }) => {
      switch (item.type) {
        case 'header':
          return <SectionHeader letter={item.letter} />;
        case 'skeleton':
          return (
            <View style={styles.cell}>
              <AppTileSkeleton />
            </View>
          );
        case 'app':
          return <DrawerAppCell app={item.app} tileWidth={tileWidth} />;
      }
    },
    [tileWidth],
  );

  return (
    <View style={styles.container}>
      {/* One blur for the whole page; the tiles on it are translucent, not blurred each. */}
      <SurfaceFill material="card" />
      <FlashList
        ref={listRef}
        onScroll={(e) => {
          pullGate.atTop[PageId.Drawer].value = e.nativeEvent.contentOffset.y <= 1 ? 1 : 0;
        }}
        scrollEventThrottle={32}
        data={rows}
        numColumns={NUM_COLUMNS}
        renderItem={renderItem}
        keyExtractor={(row) =>
          row.type === 'header' ? `h:${row.letter}` : row.type === 'skeleton' ? `s:${row.key}` : row.app.packageName
        }
        getItemType={(row) => row.type}
        overrideItemLayout={(layout, row) => {
          if (row.type === 'header') layout.span = NUM_COLUMNS;
        }}
        // Under the sticky pinned strip, the list clips at its edge instead of sliding beneath it.
        style={stripSpace ? { marginTop: insets.top + stripSpace } : undefined}
        contentContainerStyle={{
          paddingTop: stripSpace ? 0 : insets.top + 8,
          paddingBottom: insets.bottom + BOTTOM_BAR_SPACE,
          paddingLeft: PAGE_GUTTER - CELL_PAD,
          paddingRight: PAGE_GUTTER - CELL_PAD + RAIL_WIDTH,
        }}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!holding}
        drawDistance={600}
      />
      {letters.length > 1 ? (
        <LetterRail
          letters={letters}
          onLetter={jumpToLetter}
          top={insets.top + 16}
          bottom={insets.bottom + BOTTOM_BAR_SPACE}
          color={colors.onPageMuted}
          activeColor={colors.accent}
        />
      ) : null}
    </View>
  );
}

const CELL_PAD = 4;
const RAIL_WIDTH = 18;

const SectionHeader = memo(function SectionHeader({ letter }: { letter: string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const shadow = usePageTextShadow();
  return <Text style={[styles.header, shadow, { color: colors.onPage, fontFamily: fonts.bold }]}>{letter}</Text>;
});

const DrawerAppCell = memo(function DrawerAppCell({ app, tileWidth }: { app: InstalledApp; tileWidth: number }) {
  const iconUri = useResolvedAppIcon(app.packageName, app.iconUri);
  const hasNotification = useHasNotification(app.packageName);
  const { launchApp } = useAppActions(app.packageName);
  const lifted = useDragStore((state) => state.drag?.pkg === app.packageName);
  const gesture = useAppDragGesture({
    pkg: app.packageName,
    label: app.label,
    iconUri,
    source: { kind: 'list' },
    width: tileWidth,
    height: tileWidth * TILE_HEIGHT_RATIO,
    inset: CELL_PAD,
  });
  const viewRef = useRef<View>(null);
  return (
    <GestureDetector gesture={gesture}>
      {/* Must stay a real native view, or the gesture has nothing to attach to. */}
      <View ref={viewRef} style={[styles.cell, lifted && styles.lifted]} collapsable={false}>
        <AppTile
          label={app.label}
          iconUri={iconUri}
          hasNotification={hasNotification}
          onPress={() => launchApp(viewRef.current, iconUri)}
        />
      </View>
    </GestureDetector>
  );
});

/**
 * Right-edge A–Z index. Touch or drag along it to jump; the letter under the
 * finger is echoed large beside the rail so the thumb doesn't hide it.
 */
function LetterRail({
  letters,
  onLetter,
  top,
  bottom,
  color,
  activeColor,
}: {
  letters: string[];
  onLetter: (letter: string) => void;
  top: number;
  bottom: number;
  color: string;
  activeColor: string;
}) {
  const fonts = useFontFamily();
  const [height, setHeight] = useState(0);
  const [active, setActive] = useState<string | null>(null);
  const lastLetter = useRef<string | null>(null);

  const pick = useCallback(
    (y: number) => {
      if (height <= 0) return;
      const i = Math.min(letters.length - 1, Math.max(0, Math.floor((y / height) * letters.length)));
      const letter = letters[i];
      if (letter !== lastLetter.current) {
        lastLetter.current = letter;
        setActive(letter);
        haptics.hover();
        onLetter(letter);
      }
    },
    [height, letters, onLetter],
  );

  const release = useCallback(() => {
    lastLetter.current = null;
    setActive(null);
  }, []);

  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .onBegin((e) => pick(e.y))
        .onUpdate((e) => pick(e.y))
        .onFinalize(release),
    [pick, release],
  );

  return (
    <>
      <GestureDetector gesture={gesture}>
        <View
          style={[styles.rail, { top, bottom }]}
          onLayout={(e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height)}
        >
          {letters.map((letter) => (
            <Text
              key={letter}
              style={[styles.railLetter, { color: letter === active ? activeColor : color, fontFamily: fonts.medium }]}
            >
              {letter}
            </Text>
          ))}
        </View>
      </GestureDetector>
      {active ? (
        <View pointerEvents="none" style={[styles.bubble, { top: top + 40 }]}>
          <Bump value={active}>
            <Text style={[styles.bubbleText, { color: activeColor, fontFamily: fonts.bold }]}>{active}</Text>
          </Bump>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  cell: {
    padding: CELL_PAD,
  },
  lifted: {
    opacity: 0.3,
  },
  header: {
    fontSize: 24,
    paddingHorizontal: CELL_PAD + 2,
    paddingTop: 18,
    paddingBottom: 6,
  },
  rail: {
    position: 'absolute',
    right: 0,
    width: RAIL_WIDTH + 12,
    paddingRight: 6,
    alignItems: 'flex-end',
    justifyContent: 'space-evenly',
  },
  railLetter: {
    fontSize: 10,
    width: RAIL_WIDTH,
    textAlign: 'center',
  },
  bubble: {
    position: 'absolute',
    right: 56,
  },
  bubbleText: {
    fontSize: 64,
  },
});
