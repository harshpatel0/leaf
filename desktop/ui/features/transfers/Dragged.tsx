import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Surface } from '@/ui/Surface';

import { Still } from '../../parts/Still';
import { Body, Faint } from '../../parts/Words';

import { useDrag } from './drag';

const WIDTH = 250;
const HEIGHT = 72;

/** What's being dragged, beside the mouse, and what letting go would do. */
export function Dragged() {
  const { load, x, y, words, outside } = useDrag();
  const { width, height } = useWindowDimensions();
  if (!load) return null;
  const says = outside ? (load.stays ?? 'Getting it from your phone. Keep holding…') : words;
  // Stays in sight when the mouse is past the edge.
  const at = { left: Math.max(8, Math.min(width - WIDTH - 8, x + 14)), top: Math.max(8, Math.min(height - HEIGHT - 8, y + 14)) };
  return (
    <View style={[styles.at, at]}>
      <Surface material="sheet" radius={18} style={styles.card}>
        {load.still ? <Still what={load.still} style={styles.still} /> : null}
        <View style={styles.words}>
          <Body>{load.label}</Body>
          {says ? <Faint>{says}</Faint> : null}
        </View>
      </Surface>
    </View>
  );
}

const styles = StyleSheet.create({
  at: { position: 'absolute', width: WIDTH, alignItems: 'flex-start', pointerEvents: 'none', zIndex: 1000 },
  card: { maxWidth: WIDTH, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  still: { width: 48, height: 48, borderRadius: 10 },
  words: { flexShrink: 1, minWidth: 0 },
});
