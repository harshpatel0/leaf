import { create } from 'zustand';

import type { WindowFeature } from '../../link/feature';
import { host, leads } from '../../link/host';
import { may, send, useLink } from '../../link/link';
import { share } from '../../link/shared';

import { FromPhone } from './FromPhone';

interface Copied {
  text: string;
  at: number;
  /** It's on this computer's clipboard. */
  taken: boolean;
}

/** The last text that came from the phone. Only here, and never kept: it's on this computer's clipboard anyway. */
export const useCopied = create<{ last: Copied | null }>()(() => ({ last: null }));

share('copied', useCopied);

export async function take(text: string, at = Date.now()) {
  const taken = await host.call('copy', { text }).then(() => true, () => false);
  useCopied.setState({ last: { text, at, taken } });
}

export const forget = () => useCopied.setState({ last: null });

const sharing: Partial<WindowFeature> = {
  allowed: (permissions) => {
    const on = permissions.includes('clipboard');
    void host.call('share_copies', { phone: on ? useLink.getState().phone : null });
    if (!on) forget();
  },
  gone: () => {
    void host.call('share_copies', { phone: null });
    forget();
  },
  hear: { clip: ({ text }) => void take(text) },
  event: {
    copied: ({ text }) => {
      if (may('clipboard')) void send({ t: 'clip', text });
    },
  },
};

/** Text copied on either side, and pictures copied here (Rust sends those itself). Both the phone and the Rust side leave out what's marked as secret. */
export const clipboard: WindowFeature = {
  name: 'clipboard',
  home: { place: 'left', permission: 'clipboard', Panel: FromPhone },
  // The other windows see what this one took.
  ...(leads ? sharing : {}),
};
