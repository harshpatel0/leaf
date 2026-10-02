import { usePathname } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PAGE_GUTTER } from '@/consts/layout';
import { PageId } from '@/consts/pages';
import { useStickyStripSpace } from '@/data/pinnedStripStore';
import { useRootStore } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { NavBanner } from '@/root/widgets/gps/nav/NavHud';
import { useNavigating } from '@/root/widgets/gps/nav/navStore';

/**
 * While navigating, the next turn rides over every Leaf page, so you needn't be looking at the GPS card on Root.
 * Tap it to go back to the card. On Root it steps aside while the card is open, since the card shows it itself.
 */
export function NavStrip() {
  const navigating = useNavigating();
  const pathname = usePathname();
  const page = useUiStore((state) => state.settledPage);
  const cardOpen = useRootStore((state) => state.cards.some((c) => c.type === 'gps' && !c.collapsed));
  const sticky = useStickyStripSpace();
  const insets = useSafeAreaInsets();

  const hidden = pathname !== '/' || (page === PageId.Root && cardOpen);
  if (!navigating || hidden) return null;

  return (
    <View pointerEvents="box-none" style={[styles.strip, { top: insets.top + 8 + sticky }]}>
      <Pressable
        onPress={() => {
          const gps = useRootStore.getState().cards.find((c) => c.type === 'gps');
          if (gps) useRootStore.getState().setFocusCard(gps.id);
          useUiStore.getState().setCurrentPage(PageId.Root);
        }}
      >
        <NavBanner compact />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    position: 'absolute',
    left: PAGE_GUTTER,
    right: PAGE_GUTTER,
  },
});
