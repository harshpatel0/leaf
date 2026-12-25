import type { WindowFeature } from '../../link/feature';

import { Cards } from './Cards';
import { clear, hearCards, hearResult, keep, lost, restore, watchEdits } from './sync';

/** The cards on Root, to see and change. */
export const cards: WindowFeature = {
  name: 'cards',
  start: watchEdits,
  hear: { cards: hearCards, result: hearResult },
  gone: lost,
  clear,
  keep,
  restore,
  Home: Cards,
};
