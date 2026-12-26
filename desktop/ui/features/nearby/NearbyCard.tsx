import { Bluetooth } from 'lucide-react-native';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useColors } from '@/hooks/useColors';

import { usePrefs } from '../../link/prefs';
import { Plate } from '../../parts/Plate';
import { Faint, Title } from '../../parts/Words';

import { useNearbyNow } from './now';

/** On the first page while your phone's away: how Bluetooth is going. */
export function NearbyCard() {
  const colors = useColors();
  const on = usePrefs((state) => state.nearby);
  const now = useNearbyNow();
  if (!on || !now) return null;
  return (
    <Plate style={styles.card}>
      {now.busy ? <ActivityIndicator size="small" color={colors.accent} /> : <Bluetooth size={20} color={colors.accent} />}
      <View style={styles.words}>
        <Title>{now.busy ? 'Connecting over Bluetooth' : 'Bluetooth'}</Title>
        <Faint>{now.words}</Faint>
      </View>
    </Plate>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 20 },
  words: { flex: 1, minWidth: 0, gap: 4 },
});
