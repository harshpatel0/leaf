import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Glide } from './Moving';
import { Plate } from './Plate';
import { Title } from './Words';

/** A card of LeafDesk's own on the first page. `action` goes beside its title. */
export function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Plate style={styles.card}>
      <View style={styles.top}>
        <View style={styles.fill}>
          <Title>{title}</Title>
        </View>
        {action}
      </View>
      <Glide style={styles.rows}>{children}</Glide>
    </Plate>
  );
}

const styles = StyleSheet.create({
  card: { padding: 18, gap: 12 },
  rows: { gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 },
  fill: { flex: 1 },
});
