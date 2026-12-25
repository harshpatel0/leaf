import type { WindowFeature } from '../../link/feature';

import { Cards } from './Cards';
import { OrderChoice } from './OrderChoice';
import { hearSources, watchTaps } from './sources';
import { clear, hearCards, hearResult, keep, lost, restore, watchEdits } from './sync';

/** The cards on Root, to see and change. */
export const cards: WindowFeature = {
  name: 'cards',
  start: () => {
    watchEdits();
    watchTaps();
  },
  hear: { sources: hearSources, cards: hearCards, result: hearResult },
  gone: lost,
  clear,
  keep,
  restore,
  home: { place: 'middle', Panel: Cards },
  Settings: OrderChoice,
};
