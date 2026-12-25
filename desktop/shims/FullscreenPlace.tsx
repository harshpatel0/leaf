import { useRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useColors } from '@/hooks/useColors';

import { elementOf, useKeys } from '../ui/parts/mouse';
import { box, Over } from '../ui/parts/Moving';
import { Portal } from './Portal';

/** As large as a phone, which is what full screen cards are made for. */
const WIDTH = 412;
const HEIGHT = 880;
const AROUND = 24;

/** A full screen card, in a pane the size of a phone. Escape goes back, and a click beside it closes it. */
export function FullscreenPlace({ visible, onBack, children }: { visible: boolean; onBack: () => void; children: ReactNode }) {
  const colors = useColors();
  const window = useWindowDimensions();
  const pane = useRef<View>(null);
  useKeys(({ key }) => {
    if (key !== 'Escape') return false;
    // A card's settings can be over the card.
    const all = document.querySelectorAll('[data-pane]');
    if (all[all.length - 1] !== elementOf(pane)) return false;
    onBack();
    return true;
  }, visible);
  return (
    <Portal>
      <Over style={styles.over} scrim={<Pressable accessibilityLabel="Close" onPress={onBack} style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlayScrim }]} />}>
        <View {...box} style={styles.box}>
          <View
            ref={pane}
            {...({ dataSet: { pane: '' } } as object)}
            aria-modal
            style={[styles.pane, { width: Math.min(WIDTH, window.width - AROUND), height: Math.min(HEIGHT, window.height - AROUND * 2), borderColor: colors.borderStrong }]}
          >
            {children}
          </View>
        </View>
      </Over>
    </Portal>
  );
}

const styles = StyleSheet.create({
  over: { alignItems: 'center', justifyContent: 'center' },
  box: { borderRadius: 34 },
  pane: { borderRadius: 34, borderWidth: 1, overflow: 'hidden' },
});
