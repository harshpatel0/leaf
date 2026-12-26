import { useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useColors } from '@/hooks/useColors';

import { usePrefs } from '../ui/link/prefs';
import { elementOf, useKeys } from '../ui/parts/mouse';
import { box, Over } from '../ui/parts/Moving';
import { WidthEdge } from '../ui/parts/WidthEdge';
import { Portal } from './Portal';

/** As large as a phone, which is what full screen cards are made for. */
const WIDTH = 412;
const HEIGHT = 880;
const AROUND = 24;
/** Of the window, at its widest. */
const WIDEST = 0.75;

/** A full screen card, in a pane the size of a phone or as wide as you've dragged it. Escape goes back, and a click beside it closes it. */
export function FullscreenPlace({ visible, onBack, children }: { visible: boolean; onBack: () => void; children: ReactNode }) {
  const colors = useColors();
  const window = useWindowDimensions();
  const pane = useRef<View>(null);
  const kept = usePrefs((state) => state.paneWidth);
  /** While it's being dragged. */
  const [dragged, setDragged] = useState<number | null>(null);
  const least = Math.min(WIDTH, window.width - AROUND);
  const most = Math.max(least, Math.round(window.width * WIDEST));
  const fit = (to: number) => Math.round(Math.min(most, Math.max(least, to)));
  const width = fit(dragged ?? kept ?? WIDTH);
  const keep = (paneWidth: number | null) => {
    setDragged(null);
    usePrefs.setState({ paneWidth });
  };
  const edge = { width, least, most, onDrag: (to: number) => setDragged(fit(to)), onDrop: (to: number) => keep(fit(to)), onCancel: () => setDragged(null), onReset: () => keep(null) };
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
            style={[styles.pane, { width, height: Math.min(HEIGHT, window.height - AROUND * 2), borderColor: colors.borderStrong }]}
          >
            {children}
          </View>
          {most > least ? (
            <>
              <WidthEdge side="left" {...edge} />
              <WidthEdge side="right" {...edge} />
            </>
          ) : null}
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
