import { memo, useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { CascadeIn } from '@/interface/metro/CascadeIn';
import { packTiles, resolveSizes, sizeOfSpan, spanLength, TILE_GAP, unitFor, type SizeChoice } from '@/interface/metro/grid';
import { useMetroStore } from '@/interface/metro/store';
import type { TileBox } from '@/interface/metro/tiles';

export interface MosaicItem {
  key: string;
  size: SizeChoice;
  render: (box: TileBox) => ReactNode;
}

/** Tiles of every size, packed together (in Bento, with no gaps). When one is resized or moved, the rest glide to their new places. */
export function Mosaic({ items, width, columns, mounted = items.length }: { items: MosaicItem[]; width: number; columns: number; mounted?: number }) {
  const unit = unitFor(width, columns);
  const sizes = items.map((item) => item.size).join();
  const bento = useMetroStore((state) => state.defaultSize === 'bento');
  const { cells, rows } = useMemo(
    () => packTiles(resolveSizes(sizes ? (sizes.split(',') as SizeChoice[]) : []), columns, bento),
    [sizes, columns, bento],
  );
  if (items.length === 0) return null;
  return (
    <View style={{ width, height: spanLength(rows, unit) }}>
      {items.slice(0, mounted).map((item, index) => {
        const { col, row, w, h } = cells[index];
        return (
          <Cell key={item.key} x={col * (unit + TILE_GAP)} y={row * (unit + TILE_GAP)}>
            <CascadeIn index={Math.min(index, 12)}>
              {item.render({ size: sizeOfSpan(w, h), width: spanLength(w, unit), height: spanLength(h, unit) })}
            </CascadeIn>
          </Cell>
        );
      })}
    </View>
  );
}

const Cell = memo(function Cell({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  const style = useAnimatedStyle(() => {
    const glide = { duration: 260, easing: Easing.out(Easing.cubic) };
    return { transform: [{ translateX: withTiming(x, glide) }, { translateY: withTiming(y, glide) }] };
  }, [x, y]);
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0 }, style]}>{children}</Animated.View>;
});
