import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Glide } from './Moving';
import { Plate } from './Plate';
import { useSpacing } from './widths';
import { Title } from './Words';

/** A card of LeafDesk's own on the first page. `action` goes beside its title. */
export function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  const { inside, rows } = useSpacing();
  return (
    <Plate style={{ padding: inside, gap: rows }}>
      <View style={styles.top}>
        <View style={styles.fill}>
          <Title>{title}</Title>
        </View>
        {action}
      </View>
      <Glide style={{ gap: rows }}>{children}</Glide>
    </Plate>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 },
  fill: { flex: 1 },
});
