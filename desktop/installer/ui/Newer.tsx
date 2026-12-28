import { StyleSheet, View } from 'react-native';

import { Button } from '../../ui/parts/Button';
import { Faint } from '../../ui/parts/Words';

import { update, useInstaller } from './store';

/** Under everything else, when there's a newer Leaf Installer. This one still gets the newest Leaf, so it's never in the way. */
export function Newer() {
  const { choices, update: found, getting, updateWhy: why, doing } = useInstaller();
  if (doing.now === 'installing') return null;
  // There's no button to look with here, so how this was built is always said.
  const built = choices && !choices.on ? 'This build has Leaf updates disabled.' : null;
  const from = choices?.from ? `Leaf comes from ${choices.from}, not from Leaf’s maker.` : null;
  if (!found)
    return built || from ? (
      <View style={styles.row}>
        {built ? <Faint>{built}</Faint> : null}
        {from ? <Faint>{from}</Faint> : null}
      </View>
    ) : null;
  const says = getting !== null ? `Getting it, ${getting}%. It opens again when it’s done.` : (why ?? `Leaf Installer ${found.version} is out${found.able ? '' : ', on Leaf’s website'}.`);
  return (
    <View style={styles.row}>
      {from ? <Faint>{from}</Faint> : null}
      <Faint>{says}</Faint>
      {found.able && getting === null ? <Button small label="Update" onPress={() => void update()} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 12, paddingTop: 18 } });
