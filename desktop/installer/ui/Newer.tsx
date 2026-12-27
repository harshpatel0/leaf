import { StyleSheet, View } from 'react-native';

import { Button } from '../../ui/parts/Button';
import { Faint } from '../../ui/parts/Words';

import { update, useInstaller } from './store';

/** Under everything else, when there's a newer Leaf Installer. This one still gets the newest Leaf, so it's never in the way. */
export function Newer() {
  const { update: found, getting, updateWhy: why, doing } = useInstaller();
  if (!found || doing.now === 'installing') return null;
  const says = getting !== null ? `Getting it, ${getting}%. It opens again when it’s done.` : (why ?? `Leaf Installer ${found.version} is out${found.able ? '' : ', on Leaf’s website'}.`);
  return (
    <View style={styles.row}>
      <Faint>{says}</Faint>
      {found.able && getting === null ? <Button small label="Update" onPress={() => void update()} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 12, paddingTop: 18 } });
