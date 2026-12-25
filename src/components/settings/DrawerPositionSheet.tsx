import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useUiStore, type DrawerHorizontal, type DrawerVertical } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { DemoStage } from '@/showcase/DemoStage';
import { Sheet } from '@/ui/Sheet';
import { haptics } from '@/utils/haptics';

const VERTICAL: DrawerVertical[] = ['top', 'middle', 'bottom'];
const HORIZONTAL: DrawerHorizontal[] = ['left', 'center', 'right'];

export const DRAWER_POSITION_LABEL = (v: DrawerVertical, h: DrawerHorizontal) =>
  `${v[0].toUpperCase()}${v.slice(1)} ${h === 'center' ? 'centre' : h}`;

/**
 * Where drawers sit on Tiles - a 3 × 3 of little phones: top / middle /
 * bottom by left / centre / right. Pinned tiles always stay at the bottom.
 */
export function DrawerPositionSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Drawer position" above={(height) => <DemoStage demo="home" height={height} whole />}>
      <DrawerPositionGrid />
    </Sheet>
  );
}

/** The 3 × 3 of little phones - shared by the sheet and onboarding. Applies live. */
export function DrawerPositionGrid() {
  const vertical = useUiStore((state) => state.drawerVertical);
  const horizontal = useUiStore((state) => state.drawerHorizontal);
  const setPosition = useUiStore((state) => state.setDrawerPosition);
  const colors = useColors();
  const fonts = useFontFamily();

  return (
      <View style={styles.grid}>
        {VERTICAL.map((v) => (
          <View key={v} style={styles.row}>
            {HORIZONTAL.map((h) => {
              const selected = v === vertical && h === horizontal;
              return (
                <Pressable
                  key={h}
                  accessibilityLabel={DRAWER_POSITION_LABEL(v, h)}
                  onPress={() => {
                    haptics.step();
                    setPosition(v, h);
                  }}
                  style={[styles.phone, { borderColor: selected ? colors.accent : colors.borderStrong }]}
                >
                  <View
                    style={[
                      styles.area,
                      {
                        justifyContent: v === 'top' ? 'flex-start' : v === 'middle' ? 'center' : 'flex-end',
                        alignItems: h === 'left' ? 'flex-start' : h === 'center' ? 'center' : 'flex-end',
                      },
                    ]}
                  >
                    <View style={[styles.drawer, { backgroundColor: selected ? colors.accent : colors.textMuted }]} />
                  </View>
                  <View style={[styles.pinned, { backgroundColor: colors.borderStrong }]} />
                </Pressable>
              );
            })}
          </View>
        ))}
        <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          {DRAWER_POSITION_LABEL(vertical, horizontal)}. Pinned tiles stay at the bottom, pinned widgets at the top
        </Text>
      </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    paddingHorizontal: 28,
    gap: 14,
    paddingBottom: 8,
  },
  row: {
    flexDirection: 'row',
    gap: 14,
  },
  phone: {
    flex: 1,
    aspectRatio: 0.62,
    borderRadius: 16,
    borderWidth: 2,
    padding: 8,
    gap: 6,
  },
  area: {
    flex: 1,
  },
  drawer: {
    width: '46%',
    height: '42%',
    borderRadius: 5,
  },
  pinned: {
    height: 8,
    borderRadius: 4,
  },
  caption: {
    fontSize: 12,
    textAlign: 'center',
  },
});
