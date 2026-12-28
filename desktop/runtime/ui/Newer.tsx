import { StyleSheet, View } from 'react-native';

import { Button } from '../../ui/parts/Button';
import { Faint } from '../../ui/parts/Words';

import { update, useRuntime } from './store';

/** By the name, when there's a newer Leaf Runtime. */
export function Newer() {
  const { newer, getting, updateWhy: why } = useRuntime();
  if (!newer) return null;
  const says = getting !== null ? `Getting it, ${getting}%` : (why ?? `${newer.version} is out${newer.able ? '' : ', on Leaf’s website'}`);
  return (
    <View style={styles.row}>
      <Faint>{says}</Faint>
      {newer.able && getting === null ? <Button small label="Update" onPress={() => void update()} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 10, flexShrink: 1 } });
