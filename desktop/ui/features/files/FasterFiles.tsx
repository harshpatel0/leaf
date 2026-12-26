import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { need, useCanDirect, useDirect } from '../../link/direct';
import { host } from '../../link/host';
import { useLink, way } from '../../link/link';
import { Button } from '../../parts/Button';
import { usePrefs } from '../../link/prefs';
import { useInset } from '../../parts/Plate';
import { Faint } from '../../parts/Words';

/** Over the files while they're listed over Bluetooth: opens WiFi Direct ahead of time, until you leave them. Copying one opens it anyway. */
export function FasterFiles() {
  const inset = useInset();
  const can = useCanDirect();
  const phone = useLink((link) => link.phone);
  const slow = useLink(way) === 'bluetooth';
  const { state, active } = useDirect();
  const itself = usePrefs((prefs) => prefs.direct);
  useEffect(() => {
    if (!phone || !active) return;
    return () => void host.call('need_direct', { phone, what: 'files', on: false }).catch(() => {});
  }, [phone, active]);
  if (!slow || !can || state !== 'off') return null;
  return (
    <View style={[styles.row, { backgroundColor: inset }]}>
      <View style={styles.fill}>
        <Faint>{itself ? 'You’re on Bluetooth. Looking through folders works, and WiFi Direct opens when you copy something. Start it now for previews and no wait.' : 'You’re on Bluetooth. Looking through folders works. Start WiFi Direct for previews and to copy files.'}</Faint>
      </View>
      <Button label="Start WiFi Direct" onPress={() => void need('files')} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginHorizontal: 12, marginBottom: 6, paddingVertical: 8, paddingLeft: 16, paddingRight: 8, borderRadius: 18 },
  fill: { flex: 1, minWidth: 200 },
});
