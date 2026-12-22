import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pullGate } from '@/assistant/PullDownInvoke';
import { BOTTOM_BAR_SPACE, PAGE_GUTTER } from '@/consts/layout';
import { PageId } from '@/consts/pages';
import type { InstalledApp } from '@/data/installedAppsStore';
import { DEFAULT_TILE_SETTINGS, useTilesStore } from '@/data/tilesStore';
import { useDragStore } from '@/drag/dragStore';
import { useAppDragGesture } from '@/drag/useAppDragGesture';
import { useAppActions } from '@/hooks/useAppActions';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useIconEpoch } from '@/hooks/useIconEpoch';
import { useHasNotification } from '@/hooks/usePackagesWithNotifications';
import { usePageTextShadow } from '@/hooks/usePageTextShadow';
import { useResolvedAppIcon } from '@/hooks/useResolvedAppIcon';
import { useVisibleApps } from '@/hooks/useVisibleApps';
import { PAGE_TOP } from '@/interface/metro/grid';
import { iconColourSource } from '@/interface/metro/iconColour';
import { useTilePaint } from '@/interface/metro/tilePaint';
import { Portal } from '@/ui/Portal';
import { BlurActiveContext, Cutout } from '@/ui/Surface';

const ICON_TILE = 50;
const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

type AppsRow = { type: 'header'; letter: string } | { type: 'app'; app: InstalledApp };

/** '#' for anything that doesn't start with A–Z. */
function letterOf(label: string): string {
  const first = label.trim().charAt(0).toUpperCase();
  return first >= 'A' && first <= 'Z' ? first : '#';
}

/**
 * Every app, A–Z, in one long list of names. Tap a letter for the whole alphabet and jump. Hold an app for its
 * sheet; hold and drag to carry it over to Tiles.
 */
export function MetroAppsPage() {
  const apps = useVisibleApps();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlashListRef<AppsRow>>(null);
  const holding = useDragStore((state) => state.holding || state.drag !== null);
  const [jumping, setJumping] = useState(false);

  const { rows, letterIndex } = useMemo(() => {
    const byLetter = new Map<string, InstalledApp[]>();
    for (const app of apps) {
      const letter = letterOf(app.label);
      byLetter.set(letter, [...(byLetter.get(letter) ?? []), app]);
    }
    const out: AppsRow[] = [];
    const index = new Map<string, number>();
    for (const letter of LETTERS) {
      const group = byLetter.get(letter);
      if (!group) continue;
      index.set(letter, out.length);
      out.push({ type: 'header', letter }, ...group.map((app) => ({ type: 'app' as const, app })));
    }
    return { rows: out, letterIndex: index };
  }, [apps]);

  const openJump = useCallback(() => setJumping(true), []);
  const renderItem = useCallback(
    ({ item }: { item: AppsRow }) => (item.type === 'header' ? <LetterHeader letter={item.letter} onPress={openJump} /> : <AppRow app={item.app} />),
    [openJump],
  );

  return (
    <View style={styles.fill}>
      <FlashList
        ref={listRef}
        data={rows}
        renderItem={renderItem}
        keyExtractor={(row) => (row.type === 'header' ? `h:${row.letter}` : row.app.packageName)}
        getItemType={(row) => row.type}
        style={{ marginTop: insets.top + PAGE_TOP }}
        contentContainerStyle={{ paddingHorizontal: PAGE_GUTTER, paddingBottom: insets.bottom + BOTTOM_BAR_SPACE }}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!holding}
        drawDistance={500}
        onScroll={(e) => {
          pullGate.atTop[PageId.Drawer].value = e.nativeEvent.contentOffset.y <= 1 ? 1 : 0;
        }}
        scrollEventThrottle={32}
      />
      {jumping ? (
        <JumpGrid
          has={(letter) => letterIndex.has(letter)}
          onClose={() => setJumping(false)}
          onPick={(letter) => {
            setJumping(false);
            const index = letterIndex.get(letter);
            if (index !== undefined) void listRef.current?.scrollToIndex({ index, animated: false });
          }}
        />
      ) : null}
    </View>
  );
}

const LetterHeader = memo(function LetterHeader({ letter, onPress }: { letter: string; onPress: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Pressable accessibilityLabel={`${letter}. Jump to a letter`} onPress={onPress} style={styles.headerRow}>
      <View style={[styles.letter, { borderColor: colors.accent }]}>
        <Text style={[styles.letterText, { color: colors.onPage, fontFamily: fonts.light }]}>{letter.toLowerCase()}</Text>
      </View>
    </Pressable>
  );
});

const AppRow = memo(function AppRow({ app }: { app: InstalledApp }) {
  const { packageName, label } = app;
  const colors = useColors();
  const fonts = useFontFamily();
  const shadow = usePageTextShadow();
  const active = useContext(BlurActiveContext);
  const iconUri = useResolvedAppIcon(packageName, app.iconUri);
  const iconEpoch = useIconEpoch();
  const hasNotification = useHasNotification(packageName);
  const style = useTilesStore((state) => (state.tileSettings[packageName] ?? DEFAULT_TILE_SETTINGS).style);
  const paint = useTilePaint(packageName, style, iconColourSource(iconUri, app.iconUri));
  const lifted = useDragStore((state) => state.drag?.pkg === packageName);
  const { launchApp } = useAppActions(packageName);
  const tileRef = useRef<View>(null);
  const gesture = useAppDragGesture({ pkg: packageName, label, iconUri, source: { kind: 'list' }, width: ICON_TILE, height: ICON_TILE });
  return (
    <GestureDetector gesture={gesture}>
      <View collapsable={false} style={lifted && styles.lifted}>
        <Pressable onPress={() => launchApp(tileRef.current, iconUri)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <View ref={tileRef} collapsable={false} style={styles.iconTile}>
            {paint.cutout ? <Cutout active={active} /> : null}
            <View style={[StyleSheet.absoluteFill, { backgroundColor: paint.color }]} />
            {iconUri ? (
              <Image key={iconEpoch} source={{ uri: iconUri }} style={styles.icon} contentFit="contain" cachePolicy="memory-disk" recyclingKey={iconUri} transition={0} />
            ) : null}
          </View>
          <Text style={[styles.name, shadow, { color: colors.onPage, fontFamily: fonts.regular }]} numberOfLines={1}>
            {label}
          </Text>
          {hasNotification ? <View style={[styles.mark, { backgroundColor: colors.accent }]} /> : null}
        </Pressable>
      </View>
    </GestureDetector>
  );
});

/** The whole alphabet as tiles, over everything: letters with apps are lit. */
function JumpGrid({ has, onPick, onClose }: { has: (letter: string) => boolean; onPick: (letter: string) => void; onClose: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { width } = useWindowDimensions();
  const side = Math.floor((width - 2 * PAGE_GUTTER - 3 * 8) / 4);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);
  return (
    <Portal>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={[styles.jump, { backgroundColor: colors.backgroundSolid, opacity: 0.96 }]}>
        <View style={styles.jumpGrid}>
          {LETTERS.map((letter) => {
            const lit = has(letter);
            return (
              <Pressable
                key={letter}
                disabled={!lit}
                onPress={() => onPick(letter)}
                style={({ pressed }) => [
                  styles.jumpCell,
                  { width: side, height: side * 0.68, backgroundColor: lit ? colors.accent : colors.surface },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.jumpLetter, { color: lit ? colors.accentInk : colors.textFaint, fontFamily: fonts.light }]}>{letter.toLowerCase()}</Text>
              </Pressable>
            );
          })}
        </View>
      </Pressable>
    </Portal>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  headerRow: {
    paddingTop: 14,
    paddingBottom: 6,
    alignItems: 'flex-start',
  },
  letter: {
    width: ICON_TILE,
    height: ICON_TILE,
    borderWidth: 2,
    paddingLeft: 6,
    justifyContent: 'flex-end',
  },
  letterText: {
    fontSize: 28,
    lineHeight: 36,
    includeFontPadding: false,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 5,
  },
  pressed: {
    opacity: 0.6,
  },
  lifted: {
    opacity: 0.3,
  },
  iconTile: {
    width: ICON_TILE,
    height: ICON_TILE,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  icon: {
    width: 32,
    height: 32,
  },
  name: {
    flex: 1,
    fontSize: 21,
  },
  mark: {
    width: 10,
    height: 10,
  },
  jump: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    paddingHorizontal: PAGE_GUTTER,
  },
  jumpGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  jumpCell: {
    paddingLeft: 8,
    justifyContent: 'flex-end',
  },
  jumpLetter: {
    fontSize: 30,
    lineHeight: 40,
    includeFontPadding: false,
  },
});
