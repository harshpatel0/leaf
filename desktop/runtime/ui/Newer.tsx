import { StyleSheet, View } from 'react-native';

import { Button } from '../../ui/parts/Button';
import { Faint } from '../../ui/parts/Words';

import { update, useRuntime } from './store';

/** By the name, when there's a newer Leaf Runtime, or this build gets them from somewhere of its own. */
export function Newer() {
  const { newer, choices, getting, updateWhy: why } = useRuntime();
  // There's no button to look with here, so how this was built is always said.
  const built = choices && !choices.on ? 'This build has updates disabled.' : choices?.from ? `This build updates from ${choices.from}, not from Leaf’s maker.` : null;
  if (!newer) return built ? <View style={styles.row}><Faint>{built}</Faint></View> : null;
  const says = getting !== null ? `Getting it, ${getting}%` : (why ?? `${newer.version} is out${newer.able ? '' : ', on Leaf’s website'}`);
  return (
    <View style={styles.row}>
      <Faint>{says}</Faint>
      {newer.able && getting === null ? <Button small label="Update" onPress={() => void update()} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 10, flexShrink: 1 } });
