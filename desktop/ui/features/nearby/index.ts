import type { WindowFeature } from '../../link/feature';
import { host, leads } from '../../link/host';
import { usePrefs } from '../../link/prefs';

import { NearbyChoice } from './NearbyChoice';

export function switchNearby(on: boolean): void {
  usePrefs.setState({ nearby: on });
  void host.call('use_nearby', { on });
}

/** Bluetooth: its switch, and what's in the way. The Rust side listens for phones by itself (core/src/nearby.rs), unless it's told not to. */
export const nearby: WindowFeature = {
  name: 'nearby',
  start: () => {
    if (leads && !usePrefs.getState().nearby) void host.call('use_nearby', { on: false }).catch(() => {});
  },
  Settings: NearbyChoice,
};
