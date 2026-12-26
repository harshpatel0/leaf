import type { WindowFeature } from '../../link/feature';
import { useDirect, watchYou } from '../../link/direct';
import { host, leads } from '../../link/host';
import { tell, useLink } from '../../link/link';
import { usePrefs } from '../../link/prefs';
import { isShown, useShown } from '../shown';

import { DirectChoice } from './DirectChoice';
import { DirectNow } from './DirectNow';

/** Its card in the settings asks too: WiFi may have been switched on since. */
export const lookAtDirect = (): void => void host.call('direct_unable').then((unable) => useDirect.setState({ unable }), () => {});

function sayAlways() {
  if (!leads) return;
  const { direct, directAlways } = usePrefs.getState();
  for (const { id } of useLink.getState().phones) void host.call('need_direct', { phone: id, what: 'always', on: direct && directAlways }).catch(() => {});
}

/** WiFi Direct: what Bluetooth is helped out with. When it's open is up to the Rust side (features/direct.rs), by what says it needs it. */
export const direct: WindowFeature = {
  name: 'direct',
  start: () => {
    watchYou(isShown);
    useShown.subscribe(({ on }) => on && useDirect.setState({ active: true }));
    usePrefs.subscribe((now, before) => (now.direct !== before.direct || now.directAlways !== before.directAlways) && sayAlways());
    // Once it's running, and again for each phone that's paired.
    useLink.subscribe((now, before) => {
      if (now.begun?.state === 'ready' && before.begun?.state !== 'ready') lookAtDirect();
      if (now.phones.length !== before.phones.length) sayAlways();
    });
  },
  event: {
    direct: ({ phone, state, why }) => {
      if (phone !== useLink.getState().phone) return;
      useDirect.setState(state === 'off' ? { state, kept: false, speed: null, failed: why !== null && why !== undefined } : { state, failed: false });
      if (why && leads) tell(`${why}.`);
    },
    directSpeed: ({ phone, down, up }) => {
      if (phone === useLink.getState().phone) useDirect.setState({ speed: { down, up } });
    },
  },
  clear: () => useDirect.setState({ state: 'off', failed: false, kept: false, speed: null }),
  Toast: DirectNow,
  Settings: DirectChoice,
};
