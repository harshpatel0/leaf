import { PageId } from '@/consts/pages';
import { useUiStore } from '@/data/uiStore';

import { IN_APPS, IN_TRAY } from '../../features';
import { useShown } from '../../features/shown';
import type { WindowFeature } from '../../link/feature';
import { host } from '../../link/host';

import { mirror } from './mirror';
import { fingersDown, pull } from './swipes';

const goTo = (page: PageId) => useUiStore.setState({ currentPage: page, settledPage: page, nearPage: page });

function set(on: boolean) {
  useShown.setState({ on });
  // As on the phone, it's on Tiles when you come back.
  if (!on) goTo(PageId.Tiles);
}

/** In place of `shown`, which holds the cards on Root: here you move between pages yourself. */
const shown: WindowFeature = {
  name: 'shown',
  start: () => {
    set(true);
    void host.call('is_shown').then(set, () => {});
  },
  event: { shown: ({ on }) => set(on), swipe: ({ way }) => pull(way), fingers: fingersDown, page: () => useUiStore.getState().setCurrentPage(PageId.Drawer) },
};

/** What the tray's Leaf hears from: what the classic tray does, and the apps. */
export const IN_LEAF: WindowFeature[] = [shown, ...IN_TRAY.filter(({ name }) => name !== 'shown'), ...IN_APPS.filter((feature) => !IN_TRAY.includes(feature)), mirror];
