import type { WindowFeature } from '../link/feature';
import { host } from '../link/host';
import { may, send } from '../link/link';

/** Text copied on either side. The Rust side leaves out what's marked as secret. */
export const clipboard: WindowFeature = {
  name: 'clipboard',
  allowed: (permissions) => void host.call('share_copies', { on: permissions.includes('clipboard') }),
  gone: () => void host.call('share_copies', { on: false }),
  hear: { clip: ({ text }) => void host.call('copy', { text }) },
  event: {
    copied: ({ text }) => {
      if (may('clipboard')) void send({ t: 'clip', text });
    },
  },
};
