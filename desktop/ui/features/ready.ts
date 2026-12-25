import { create } from 'zustand';

import type { WindowFeature } from '../link/feature';
import { ask } from '../link/link';

/**
 * Whether you've already said on the phone that this computer may use its photos and files. The first page shows recent ones only
 * then: asking for them has the phone ask you, and that's not for a page to do by itself.
 */
export const useReady = create<{ ready: boolean }>()(() => ({ ready: false }));

export const ready: WindowFeature = {
  name: 'ready',
  hear: { files: ({ allowed }) => useReady.setState({ ready: allowed }) },
  allowed: (may) => {
    if (!may.includes('photos') && !may.includes('files')) return useReady.setState({ ready: false });
    ask('ready', {}).then(
      (yes) => useReady.setState({ ready: yes }),
      // A Leaf from before this question.
      () => {},
    );
  },
  gone: () => useReady.setState({ ready: false }),
};
