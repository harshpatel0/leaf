import { memo, useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { CascadeIn } from '@/interface/metro/CascadeIn';
import { packTiles, spanLength, TILE_GAP, TILE_SPAN, unitFor, type TileSize } from '@/interface/metro/grid';
import type { TileBox } from '@/interface/metro/tiles';

export interface MosaicItem {
  key: string;
  size: TileSize;
  render: (box: TileBox) => ReactNode;
}

/** Tiles of every size, packed together. When one is resized or moved, the rest glide to their new places. */
export function Mosaic({ items, width, columns, mounted = items.length }: { items: MosaicItem[]; width: number; columns: number; mounted?: number }) {
  const unit = unitFor(width, columns);
  const sizes = items.map((item) => item.size).join();
  const { cells, rows } = useMemo(() => packTiles(sizes ? (sizes.split(',') as TileSize[]) : [], columns), [sizes, columns]);
  if (items.length === 0) return null;
  return (
    <View style={{ width, height: spanLength(rows, unit) }}>
      {items.slice(0, mounted).map((item, index) => {
        const span = TILE_SPAN[item.size];
        return (
          <Cell key={item.key} x={cells[index].col * (unit + TILE_GAP)} y={cells[index].row * (unit + TILE_GAP)}>
            <CascadeIn index={Math.min(index, 12)}>
              {item.render({ size: item.size, width: spanLength(Math.min(span.w, columns), unit), height: spanLength(span.h, unit) })}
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
