import { usePathname } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PinnedWidgets } from '@/components/pinned/PinnedStrip';
import { PAGE_GUTTER } from '@/consts/layout';
import { trayProgress, useStickyStripStore } from '@/data/pinnedStripStore';
import { usePinnedStore } from '@/data/pinnedStore';
import { useUiStore } from '@/data/uiStore';

/** Gap between the strip and the page content under it. */
const GAP = 8;

/**
 * The pinned strip, sticky: one layer over every home page, held at the top
 * like the search bar at the bottom — it doesn't slide with page swipes, and
 * each page leaves room under it. Only with "Keep pinned cards on screen" on;
 * otherwise the strip lives on Tiles.
 */
export function StickyPinnedStrip() {
  const sticky = useUiStore((state) => state.pinnedStripOnRoot);
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const hidePinnedTiles = useUiStore((state) => state.hidePinnedTiles);
  const hasPinnedApps = usePinnedStore((state) => state.items.some((item) => item.kind === 'app'));
  const show = sticky && pathname === '/';

  // Hidden: pages stop leaving room for it.
  useEffect(() => {
    if (!show) useStickyStripStore.setState({ height: 0 });
  }, [show]);

  if (!show) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.strip, { top: insets.top + GAP }]}
      onLayout={(e: LayoutChangeEvent) => {
        const h = e.nativeEvent.layout.height;
        useStickyStripStore.setState({ height: h > 0 ? h + GAP : 0 });
      }}
    >
      {/* Still folds away card by card as the pinned-tiles tray comes up. */}
      <PinnedWidgets fold={hidePinnedTiles && hasPinnedApps ? trayProgress : undefined} />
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
