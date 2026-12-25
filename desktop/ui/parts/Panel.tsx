import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Surface } from '@/ui/Surface';

import { Title } from './Words';

/** A card of LeafDesk's own on the first page. `action` goes beside its title. */
export function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Surface material="card" radius={26} style={styles.card}>
      <View style={styles.top}>
        <View style={styles.fill}>
          <Title>{title}</Title>
        </View>
        {action}
      </View>
      {children}
    </Surface>
  );
}

const styles = StyleSheet.create({
  card: { padding: 18, gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 },
  fill: { flex: 1 },
});
