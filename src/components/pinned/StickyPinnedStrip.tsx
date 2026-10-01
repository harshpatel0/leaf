import { usePathname } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PinnedWidgets, TuckVeil } from '@/components/pinned/PinnedStrip';
import { PAGE_GUTTER } from '@/consts/layout';
import { trayProgress, useStickyStripStore } from '@/data/pinnedStripStore';
import { isShelfItem, usePinnedStore } from '@/data/pinnedStore';
import { useUiStore } from '@/data/uiStore';

/** Gap between the strip and the page content under it. */
const GAP = 8;
/** The strip's last resting (unfolded) room, kept across it being hidden and shown again. */
let restingHeight = 0;

/**
 * The pinned strip, sticky: one layer over every home page, held at the top
 * like the search bar at the bottom - it doesn't slide with page swipes, and
 * each page leaves room under it. Only with "Keep pinned cards on screen" on;
 * otherwise the strip lives on Tiles.
 */
export function StickyPinnedStrip() {
  const sticky = useUiStore((state) => state.pinnedStripOnRoot);
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const hidePinnedTiles = useUiStore((state) => state.hidePinnedTiles);
  const hasPinnedApps = usePinnedStore((state) => state.items.some(isShelfItem));
  const show = sticky && pathname === '/';

  // Hidden (Settings on top): pages stop leaving room for it. Shown again while the tray is still up
  // (the cards folded away): it can't be measured folded, so it comes back at its last resting size -
  // without it Tiles has no room to lift the drawers into.
  useEffect(() => {
    if (!show) useStickyStripStore.setState({ height: 0 });
    else if (trayProgress.value > 0 && restingHeight > 0) useStickyStripStore.setState({ height: restingHeight });
  }, [show]);

  if (!show) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.strip, { top: insets.top + GAP }]}
      onLayout={(e: LayoutChangeEvent) => {
        // Folding under the tray changes its height every frame: pages leave room for its
        // resting size only, rather than re-laying out all three pages per frame.
        if (trayProgress.value > 0) return;
        const h = e.nativeEvent.layout.height;
        const height = h > 0 ? h + GAP : 0;
        restingHeight = height;
        if (useStickyStripStore.getState().height !== height) useStickyStripStore.setState({ height });
      }}
    >
      {/* As the pinned-tiles tray comes up, the cards fold up into a frosted veil under the status bar. */}
      {hidePinnedTiles && hasPinnedApps ? (
        <TuckVeil progress={trayProgress} reachUp={insets.top + GAP}>
          <PinnedWidgets fold={trayProgress} />
        </TuckVeil>
      ) : (
        <PinnedWidgets />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    position: 'absolute',
    left: PAGE_GUTTER - 4,
    right: PAGE_GUTTER - 4,
  },
});
