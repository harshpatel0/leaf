import { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { hasPinnedCardRenderer, renderPinnedCard } from '@/components/pinned/registry';
import { LIVE_CARD_ID, usePinnedStore } from '@/data/pinnedStore';
import { useUiStore } from '@/data/uiStore';

/** Each card's share of the tray pull while folding (the rest is the stagger between cards). */
const FOLD_SPAN = 0.5;
const GAP = 8;

/**
 * Pinned Root widgets as slim strips — always at the top of Tiles. Renders
 * nothing when none are pinned (or before Root has registered its renderer).
 *
 * `fold` (0–1, the pinned-tiles tray) folds them away one by one as the tray
 * comes up — the bottom card first, working up — and back in reverse as it
 * goes down, following the finger.
 */
export function PinnedWidgets({ fold }: { fold?: SharedValue<number> }) {
  const items = usePinnedStore((state) => state.items);
  const autoPinLive = useUiStore((state) => state.autoPinLive);
  const cards = items.filter((item) => item.kind === 'card' && item.cardId !== LIVE_CARD_ID);
  // Live things pin themselves (setting on by default), or when pinned by hand.
  const showLive = autoPinLive || items.some((item) => item.kind === 'card' && item.cardId === LIVE_CARD_ID);
  if (!hasPinnedCardRenderer() || (cards.length === 0 && !showLive)) return null;

  // Each renderer draws its own surface — and nothing at all when it has
  // nothing to show (the Live strip when nothing is live).
  const entries = [
    ...(showLive ? [{ key: LIVE_CARD_ID, cardId: LIVE_CARD_ID }] : []),
    ...cards.flatMap((item) => (item.kind === 'card' ? [{ key: item.id, cardId: item.cardId }] : [])),
  ];
  return (
    <View>
      {entries.map((entry, index) => (
        <FoldItem key={entry.key} fold={fold} order={entries.length - 1 - index} count={entries.length}>
          {renderPinnedCard(entry.cardId, entry.key)}
        </FoldItem>
      ))}
    </View>
  );
}

/** One pinned card that folds up and away over its slice of the tray pull. */
function FoldItem({
  fold,
  order,
  count,
  children,
}: {
  fold?: SharedValue<number>;
  /** 0 = folds first (the bottom card). */
  order: number;
  count: number;
  children: React.ReactNode;
}) {
  const [height, setHeight] = useState(0);
  /** The renderer drew nothing (e.g. the Live strip with nothing live): no gap either. */
  const [empty, setEmpty] = useState(false);
  const start = count > 1 ? (order * (1 - FOLD_SPAN)) / (count - 1) : 0;

  const style = useAnimatedStyle(() => {
    if (!fold) return {};
    const p = Math.min(1, Math.max(0, (fold.value - start) / FOLD_SPAN));
    return {
      // Unfolded: its natural size, so a card that changed while tucked shows in full.
      height: p > 0 && height > 0 ? height * (1 - p) : 'auto',
      opacity: 1 - p,
      transform: [{ translateY: -p * 14 }, { scale: 1 - p * 0.05 }],
    };
  });

  return (
    <Animated.View style={[styles.fold, style]}>
      <View
        style={!empty && styles.item}
        onLayout={(e: LayoutChangeEvent) => {
          // Measure only while fully unfolded — never a part-folded size.
          if (!fold || fold.value === 0) setHeight(e.nativeEvent.layout.height);
        }}
      >
        <View onLayout={(e: LayoutChangeEvent) => setEmpty(e.nativeEvent.layout.height === 0)}>{children}</View>
      </View>
    </Animated.View>
  );
}

/**
 * Pinned apps as a row of tiles — at the bottom of Tiles, just above the bar.
 * `renderApp` comes from Tiles so they share the drawer grid's sizing.
 */
export function PinnedApps({ renderApp }: { renderApp: (packageName: string) => React.ReactNode }) {
  const items = usePinnedStore((state) => state.items);
  const apps = items.filter((item) => item.kind === 'app');
  if (apps.length === 0) return null;

  return (
    <View style={styles.apps}>
      {apps.map((item) => (item.kind === 'app' ? <View key={item.id}>{renderApp(item.packageName)}</View> : null))}
    </View>
  );
}

const styles = StyleSheet.create({
  fold: {
    overflow: 'hidden',
  },
  // Spacing lives inside each card's fold, so a folded card leaves no gap behind.
  item: {
    paddingBottom: GAP,
  },
  apps: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});
