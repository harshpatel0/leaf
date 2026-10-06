import { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { LinearTransition, runOnJS, useAnimatedReaction, useAnimatedStyle, ZoomIn, ZoomOut, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { hasPinnedCardRenderer, renderPinnedCard } from '@/components/pinned/registry';
import { isShelfItem, LIVE_CARD_ID, usePinnedStore, type PinnedFolder, type PinnedShortcut } from '@/data/pinnedStore';
import { MEMBER_STAGGER_MS } from '@/components/tiles/ShelfTiles';
import { useRootStore, type WidgetType } from '@/data/rootStore';
import { useShelfStore } from '@/data/shelfUiStore';
import { useUiStore } from '@/data/uiStore';
import { BlurActiveContext, SurfaceFill } from '@/ui/Surface';

/** Each card's share of the tray pull while folding (the rest is the stagger between cards). */
const FOLD_SPAN = 0.5;
const GAP = 8;
/** Settings → Slim pinned cards. */
const GAP_SLIM = 5;

/**
 * Pinned Root widgets as slim strips - always at the top of Tiles. Renders
 * nothing when none are pinned (or before Root has registered its renderer).
 *
 * `fold` (0–1, the pinned-tiles tray) folds them away one by one as the tray
 * comes up - the bottom card first, working up - and back in reverse as it
 * goes down, following the finger.
 */
export function PinnedWidgets({ fold }: { fold?: SharedValue<number> }) {
  const items = usePinnedStore((state) => state.items);
  const autoPinLive = useUiStore((state) => state.autoPinLive);
  const rootCards = useRootStore((state) => state.cards);
  const disabledWidgets = useRootStore((state) => state.disabledWidgets);
  const cards = items.filter(
    (item) =>
      item.kind === 'card' &&
      item.cardId !== LIVE_CARD_ID &&
      // A switched-off widget's pinned card waits out of sight too.
      !disabledWidgets.includes(rootCards.find((card) => card.id === item.cardId)?.type as WidgetType),
  );
  // Live things pin themselves (setting on by default), or when pinned by hand.
  const showLive = autoPinLive || items.some((item) => item.kind === 'card' && item.cardId === LIVE_CARD_ID);
  if (!hasPinnedCardRenderer() || (cards.length === 0 && !showLive)) return null;

  // Each renderer draws its own surface - and nothing at all when it has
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

/** Frost hidden off the top of the screen (its top corners never show). */
const VEIL_BLEED = 28;
/** How far the veil's lit edge peeks below the status bar. */
const VEIL_PEEK = 10;
const GLOW_HEIGHT = 32;

/**
 * Pinned cards tucked away while the pinned-tiles tray is up: they fold up
 * into a frosted veil that sits just under the status bar, only its glowing
 * lower edge showing - "they're up there", mirroring the tray at the bottom.
 * `progress` is the tray (0–1); `reachUp` is how far the strip sits below the
 * top of the screen.
 */
export function TuckVeil({ progress, reachUp = 0, children }: { progress: SharedValue<number>; reachUp?: number; children: React.ReactNode }) {
  // The blur runs only while the tray is at least part-way up.
  const [live, setLive] = useState(false);
  useAnimatedReaction(
    () => progress.value > 0.01,
    (now, before) => {
      if (now !== before) runOnJS(setLive)(now);
    },
  );
  const veilStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    // Slides down out of the top edge as the tray comes up.
    transform: [{ translateY: (1 - progress.value) * -(reachUp + VEIL_PEEK) }],
  }));

  return (
    <View pointerEvents={live ? 'none' : 'box-none'}>
      {children}
      <Animated.View
        pointerEvents="none"
        style={[styles.veil, { top: -(reachUp + VEIL_BLEED), height: VEIL_BLEED + reachUp + VEIL_PEEK - 8 }, veilStyle]}
      >
        <BlurActiveContext.Provider value={live}>
          <SurfaceFill material="card" borderRadius={28} />
        </BlurActiveContext.Provider>
        <View style={styles.glow}>
          <Svg width="100%" height={GLOW_HEIGHT}>
            <Defs>
              <LinearGradient id="tuckGlow" x1="0" y1="1" x2="0" y2="0">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.14} />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height={GLOW_HEIGHT} fill="url(#tuckGlow)" />
          </Svg>
        </View>
      </Animated.View>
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
  const slim = useUiStore((state) => state.slimPinned);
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
        style={!empty && (slim ? styles.itemSlim : styles.item)}
        onLayout={(e: LayoutChangeEvent) => {
          // Measure only while fully unfolded - never a part-folded size.
          if (!fold || fold.value === 0) setHeight(e.nativeEvent.layout.height);
        }}
      >
        <View onLayout={(e: LayoutChangeEvent) => setEmpty(e.nativeEvent.layout.height === 0)}>{children}</View>
      </View>
    </Animated.View>
  );
}

/**
 * The bottom shelf: pinned apps, app shortcuts and folders as a row of tiles - 
 * at the bottom of Tiles, just above the bar. The renderers come from Tiles so
 * they share the drawer grid's sizing.
 */
export function PinnedApps({
  renderApp,
  renderShortcut,
  renderFolder,
  renderFolderMember,
}: {
  renderApp: (packageName: string) => React.ReactNode;
  renderShortcut: (item: PinnedShortcut) => React.ReactNode;
  renderFolder: (item: PinnedFolder) => React.ReactNode;
  /** One tile of an open folder (an app or a shortcut), by member key. */
  renderFolderMember: (key: string) => React.ReactNode;
}) {
  const items = usePinnedStore((state) => state.items);
  const openFolderId = useShelfStore((state) => state.openFolderId);
  const shelf = items.filter(isShelfItem);
  if (shelf.length === 0) return null;

  return (
    <View style={styles.apps}>
      {shelf.flatMap((item) => [
        <Animated.View key={item.id} layout={LinearTransition.duration(220)}>
          {item.kind === 'app'
            ? renderApp(item.packageName)
            : item.kind === 'shortcut'
              ? renderShortcut(item)
              : item.kind === 'folder'
                ? renderFolder(item)
                : null}
        </Animated.View>,
        // An open folder's tiles sit right after it, so everything behind them is pushed along (and wraps).
        ...(item.kind === 'folder' && item.id === openFolderId
          ? item.packageNames.map((key, i) => (
              <Animated.View
                key={`${item.id}/${key}`}
                layout={LinearTransition.duration(220)}
                entering={ZoomIn.duration(200).delay(i * MEMBER_STAGGER_MS)}
                exiting={ZoomOut.duration(120)}
              >
                {renderFolderMember(key)}
              </Animated.View>
            ))
          : []),
      ])}
    </View>
  );
}

const styles = StyleSheet.create({
  veil: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderRadius: 28,
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: GLOW_HEIGHT,
  },
  fold: {
    overflow: 'hidden',
  },
  // Spacing lives inside each card's fold, so a folded card leaves no gap behind.
  item: {
    paddingBottom: GAP,
  },
  itemSlim: {
    paddingBottom: GAP_SLIM,
  },
  apps: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});
