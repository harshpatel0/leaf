import type { WindowFeature } from '../../link/feature';
import { host, leads } from '../../link/host';
import { tell } from '../../link/link';
import { usePrefs } from '../../link/prefs';

import { CableChoice } from './CableChoice';

/** Switched back off if it can't be had, and says why. */
export async function switchCable(on: boolean): Promise<void> {
  usePrefs.setState({ cable: on });
  await host.call('use_cable', { on }).catch((e: unknown) => {
    usePrefs.setState({ cable: false });
    tell(String(e));
  });
}

/** Connecting to phones that are plugged in. The Rust side does the looking. */
export const cable: WindowFeature = {
  name: 'cable',
  start: () => {
    if (leads && usePrefs.getState().cable) void host.call('use_cable', { on: true }).catch(() => {});
  },
  Settings: CableChoice,
};
