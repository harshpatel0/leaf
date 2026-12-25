import { create } from 'zustand';

import { PageId } from '@/consts/pages';
import { useUiStore } from '@/data/uiStore';

import type { WindowFeature } from '../link/feature';
import { host } from '../link/host';

/** Whether this window can be seen. Put away in the tray it still hears everything, but needn't ask for anything. */
export const useShown = create<{ on: boolean }>()(() => ({ on: true }));

export const isShown = (): boolean => useShown.getState().on;

function set(on: boolean) {
  useShown.setState({ on });
  // Leaf's cards rest unless they're on the page that's showing.
  const page = on ? PageId.Root : PageId.Tiles;
  useUiStore.setState({ currentPage: page, settledPage: page, nearPage: page });
}

export const shown: WindowFeature = {
  name: 'shown',
  start: () => {
    set(true);
    void host.call('is_shown').then(set, () => {});
  },
  event: { shown: ({ on }) => set(on) },
};
