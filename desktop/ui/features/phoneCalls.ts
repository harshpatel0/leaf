import { startInstalledAppsSync } from '@/data/installedAppsStore';
import { startLiveSync } from '@/data/liveStore';
import { useRootStore } from '@/data/rootStore';
import { startUsageSync } from '@/data/usageStore';

import { changed } from '../../shims/phone';
import type { WindowFeature } from '../link/feature';

/** What Leaf starts with the app, for the cards that need it. Here, not before there's such a card. */
const SYNCS: { cards: string[]; start: () => void }[] = [
  { cards: ['screentime', 'media', 'messagereminders'], start: startInstalledAppsSync },
  { cards: ['media'], start: startLiveSync },
  { cards: ['screentime'], start: startUsageSync },
];

const waiting = new Set(SYNCS);

function startNeeded() {
  const types = new Set<string>(useRootStore.getState().cards.map((card) => card.type));
  for (const sync of waiting) {
    if (!sync.cards.some((type) => types.has(type))) continue;
    waiting.delete(sync);
    sync.start();
  }
}

/** Has the native modules in shims/ ask again when the phone says something's different, or is back. */
export const phoneCalls: WindowFeature = {
  name: 'phoneCalls',
  start: () => void useRootStore.subscribe((now, before) => now.cards !== before.cards && startNeeded()),
  hear: { changed: ({ what }) => changed(what) },
  allowed: () => changed(['notifications', 'media', 'transtrack', 'apps']),
  gone: () => changed(['media']),
};
