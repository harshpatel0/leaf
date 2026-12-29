/** Root, Tiles and Drawer beside the Leaf bar, for a mouse, and to say where you are. */
import { LayoutGrid, LayoutList, Grip } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { SEARCH_BAR } from '@/components/SearchOverlay';
import { PageId } from '@/consts/pages';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { SurfaceFill } from '@/ui/Surface';

const PAGES = [
  { page: PageId.Root, label: 'Root', Icon: LayoutList },
  { page: PageId.Tiles, label: 'Tiles', Icon: LayoutGrid },
  { page: PageId.Drawer, label: 'Drawer', Icon: Grip },
];
/** The Leaf button's size, beside it. */
const EACH = 40;
/** As much at each end as above and below, so what's lit sits in the middle of the pill's round end. */
const PAD = (SEARCH_BAR.height - EACH) / 2;
/** What the bar leaves for it. */
export const SWITCHER_ROOM = PAGES.length * EACH + 2 * PAD + 8;

export function Switcher() {
  const colors = useColors();
  const near = useUiStore((state) => state.nearPage);
  return (
    <View style={styles.all} accessibilityRole="tablist">
      <SurfaceFill material="card" borderRadius={SEARCH_BAR.height / 2} />
      {PAGES.map(({ page, label, Icon }) => (
        <Pressable
          key={page}
          accessibilityRole="tab"
          accessibilityLabel={label}
          aria-selected={page === near}
          onPress={() => useUiStore.getState().setCurrentPage(page)}
          style={[styles.one, page === near && { backgroundColor: colors.accent }]}
        >
          <Icon size={17} color={page === near ? colors.accentInk : colors.text} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { position: 'absolute', right: SEARCH_BAR.side, bottom: SEARCH_BAR.bottomGap, height: SEARCH_BAR.height, flexDirection: 'row', alignItems: 'center', paddingHorizontal: PAD, borderRadius: SEARCH_BAR.height / 2 },
  one: { width: EACH, height: EACH, borderRadius: EACH / 2, alignItems: 'center', justifyContent: 'center' },
});
