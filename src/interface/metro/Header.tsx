import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PAGE_GUTTER } from '@/consts/layout';
import { PageId, PAGE_ORDER } from '@/consts/pages';
import { usePagerNav } from '@/context/PagerNavContext';
import { messagesVeil } from '@/data/messagesStore';
import { useStickyStripStore } from '@/data/pinnedStripStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { usePageTextShadow } from '@/hooks/usePageTextShadow';

export const HEADER_HEIGHT = 66;
const TITLE: Record<PageId, string> = { [PageId.Root]: 'root', [PageId.Tiles]: 'tiles', [PageId.Drawer]: 'apps' };
const GAP = 20;

/**
 * The page names, huge, along the top: the one you're on at the left edge, the rest running off to the right.
 * They slide a title's width while the pages slide a screen's - Metro's pivot. Tap one to go there.
 */
export function PivotHeader() {
  const insets = useSafeAreaInsets();
  const { pageProgress, goToPage } = usePagerNav();
  const [widths, setWidths] = useState<number[]>(() => PAGE_ORDER.map(() => 0));

  // Every page leaves room for it, the way they do for Ratio's sticky pinned strip.
  useEffect(() => {
    useStickyStripStore.setState({ height: HEADER_HEIGHT });
    return () => useStickyStripStore.setState({ height: 0 });
  }, []);

  const starts = widths.map((_, i) => widths.slice(0, i).reduce((sum, w) => sum + w + GAP, 0));
  const rowStyle = useAnimatedStyle(() => ({
    // At a Glance, pulled down, has a title of its own.
    opacity: 1 - Math.min(1, Math.max(0, messagesVeil.progress.value) * 2),
    transform: [{ translateX: -interpolate(pageProgress.value, [0, 1, 2], starts) }],
  }));

  return (
    <View pointerEvents="box-none" style={[styles.header, { top: insets.top }]}>
      <Animated.View pointerEvents="box-none" style={[styles.row, rowStyle]}>
        {PAGE_ORDER.map((page, i) => (
          <Title
            key={page}
            page={page}
            progress={pageProgress}
            onPress={() => goToPage(page)}
            onLayout={(e) => {
              const { width } = e.nativeEvent.layout;
              setWidths((all) => (all[i] === width ? all : all.map((w, j) => (j === i ? width : w))));
            }}
          />
        ))}
      </Animated.View>
    </View>
  );
}

function Title({
  page,
  progress,
  onPress,
  onLayout,
}: {
  page: PageId;
  progress: SharedValue<number>;
  onPress: () => void;
  onLayout: (e: LayoutChangeEvent) => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const shadow = usePageTextShadow();
  const style = useAnimatedStyle(() => ({ opacity: interpolate(Math.abs(progress.value - page), [0, 1], [1, 0.38], 'clamp') }));
  return (
    <Pressable accessibilityRole="tab" onPress={onPress} onLayout={onLayout}>
      <Animated.Text style={[styles.title, shadow, { color: colors.onPage, fontFamily: fonts.light }, style]}>{TITLE[page]}</Animated.Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: HEADER_HEIGHT,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    paddingLeft: PAGE_GUTTER,
    gap: GAP,
    // Wider than the screen: the titles run off its edge, never squashed.
    width: 1200,
  },
  title: {
    fontSize: 48,
    lineHeight: 62,
    letterSpacing: -1.6,
    includeFontPadding: false,
  },
});
