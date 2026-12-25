import { StyleSheet, View } from 'react-native';

import { KeyStorage } from '../../KeyStorage';
import type { WindowFeature } from '../../link/feature';
import { useGuard } from '../../link/guard';

import { LockChoices } from './LockChoices';

function Settings() {
  return (
    <View style={styles.all}>
      <LockChoices />
      <KeyStorage />
    </View>
  );
}

/** Windows Hello, and where LeafDesk's keys are. */
export const guard: WindowFeature = {
  name: 'guard',
  event: { locks: ({ locks }) => useGuard.setState({ locks }) },
  Settings,
};

const styles = StyleSheet.create({ all: { gap: 28 } });
