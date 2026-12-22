import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { TILE_SPAN, type TileSize } from '@/interface/metro/grid';
import { useMetroStore, useTileSize } from '@/interface/metro/store';
import { haptics } from '@/utils/haptics';

const SIZES: { size: TileSize; label: string }[] = [
  { size: 'small', label: 'Small' },
  { size: 'wide', label: 'Wide' },
  { size: 'medium', label: 'Medium' },
  { size: 'large', label: 'Large' },
];
const UNIT = 11;

/** In an app's, shortcut's or folder's sheet: how big its tile is. */
export function TileOptions({ tileKey }: { tileKey: string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const current = useTileSize(tileKey);
  return (
    <View style={styles.row}>
      {SIZES.map(({ size, label }) => {
        const selected = size === current;
        return (
          <Pressable
            key={size}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${label} tile`}
            onPress={() => {
              haptics.step();
              useMetroStore.getState().setSize(tileKey, size);
            }}
            style={[styles.option, { backgroundColor: colors.tile, borderColor: selected ? colors.accent : 'transparent' }]}
          >
            <View style={styles.shape}>
              <View style={{ width: TILE_SPAN[size].w * UNIT, height: TILE_SPAN[size].h * UNIT, backgroundColor: selected ? colors.accent : colors.textMuted }} />
            </View>
            <Text style={[styles.label, { color: colors.text, fontFamily: fonts.medium }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  option: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 2,
    paddingVertical: 10,
    gap: 6,
  },
  shape: {
    height: 2 * UNIT,
    justifyContent: 'center',
  },
  label: {
    fontSize: 12,
  },
});
