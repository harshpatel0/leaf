import { StyleSheet, View } from 'react-native';

import { KeyStorage } from '../../KeyStorage';
import type { WindowFeature } from '../../link/feature';
import { isShut, useGuard } from '../../link/guard';
import { host } from '../../link/host';
import { begin, useLink } from '../../link/link';

import { LockChoices } from './LockChoices';

function Settings() {
  return (
    <View style={styles.all}>
      {host.windows ? <LockChoices /> : null}
      <KeyStorage />
    </View>
  );
}

/** Windows Hello, and where LeafDesk's keys are. */
export const guard: WindowFeature = {
  name: 'guard',
  event: {
    locks: ({ locks }) => {
      useGuard.setState({ locks });
      // Unlocked in the other window.
      if (useLink.getState().begun?.state === 'locked' && !isShut('app')) void begin();
    },
  },
  Settings,
};

const styles = StyleSheet.create({ all: { gap: 28 } });
