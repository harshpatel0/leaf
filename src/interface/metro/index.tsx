import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { Pager } from '@/components/Pager';
import { RootPage } from '@/components/pages/RootPage';
import { PageId } from '@/consts/pages';
import { usePagerNav } from '@/context/PagerNavContext';
import { useStickyStripStore } from '@/data/pinnedStripStore';
import { DEFAULT_TILE_SETTINGS, useTilesStore } from '@/data/tilesStore';
import type { DragItem } from '@/drag/dragStore';
import { MetroAppsPage } from '@/interface/metro/AppsPage';
import { MetroBackdrop } from '@/interface/metro/Backdrop';
import { MetroSettings } from '@/interface/metro/Settings';
import { useMetroStore } from '@/interface/metro/store';
import { iconFace } from '@/interface/metro/Tile';
import { TileOptions } from '@/interface/metro/TileOptions';
import { useTilePaint } from '@/interface/metro/tilePaint';
import { MetroTilesPage } from '@/interface/metro/TilesPage';
import type { InterfaceParts } from '@/interface/types';
import { Cutout } from '@/ui/Surface';

/** The same three pages in the same places as Ratio's, so everything that moves between them (search, Leaf, dragging) just works. */
function MetroHome() {
  // The strip over every page is Ratio's: leave no room for it.
  useEffect(() => useStickyStripStore.setState({ height: 0 }), []);
  return (
    <Pager
      pages={{
        [PageId.Root]: (
          <ParallaxPage page={PageId.Root}>
            <RootPage />
          </ParallaxPage>
        ),
        [PageId.Tiles]: (
          <ParallaxPage page={PageId.Tiles}>
            <MetroTilesPage />
          </ParallaxPage>
        ),
        [PageId.Drawer]: (
          <ParallaxPage page={PageId.Drawer}>
            <MetroAppsPage />
          </ParallaxPage>
        ),
      }}
    />
  );
}

/** What's on a page trails behind the page itself and catches up as it lands. */
function ParallaxPage({ page, children }: { page: PageId; children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const { pageProgress } = usePagerNav();
  const parallax = useMetroStore((state) => state.parallax);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: parallax ? (page - pageProgress.value) * width * 0.18 : 0 }] }));
  return <Animated.View style={[styles.fill, style]}>{children}</Animated.View>;
}

/** The tile under your finger. */
function DragTile({ drag }: { drag: DragItem }) {
  const style = useTilesStore((state) => (state.tileSettings[drag.pkg] ?? DEFAULT_TILE_SETTINGS).style);
  const paint = useTilePaint(drag.pkg, style, drag.iconUri);
  const { width, height, label, iconUri } = drag;
  return (
    <Animated.View style={{ width, height, overflow: 'hidden' }}>
      {paint.cutout ? <Cutout /> : null}
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: paint.color }]} />
      {iconFace({ label, iconUri }).render({ paint, size: width < 110 ? 'small' : width > height ? 'wide' : 'medium', width, height })}
    </Animated.View>
  );
}

export const metroParts: InterfaceParts = {
  Home: MetroHome,
  Backdrop: MetroBackdrop,
  Settings: MetroSettings,
  TileOptions,
  renderDragTile: (drag) => <DragTile drag={drag} />,
};

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
