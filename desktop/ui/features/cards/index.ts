import type { WindowFeature } from '../../link/feature';

import { fetching } from '../../link/fetching';

import { Cards } from './Cards';
import { OrderChoice } from './OrderChoice';
import { PackedPins, Pins } from './Pins';
import { hearSources, watchTaps } from './sources';
import { clear, hearCards, hearMarks, hearResult, keep, lost, restore, watchEdits } from './sync';

let done = () => {};

/** The cards on Root, to see and change. */
export const cards: WindowFeature = {
  name: 'cards',
  start: () => {
    watchEdits();
    watchTaps();
  },
  hear: {
    sources: hearSources,
    cards: (message) => {
      if (hearMarks(message)) return;
      done();
      hearCards(message);
    },
    result: hearResult,
  },
  allowed: () => {
    done();
    done = fetching('Fetching your latest cards…');
  },
  gone: () => {
    done();
    lost();
  },
  clear,
  keep,
  restore,
  home: { place: 'middle', Panel: Cards },
  Settings: OrderChoice,
};

/** The ones pinned to Tiles, above everything. They come with the cards. */
export const pins: WindowFeature = { name: 'pins', home: { place: 'top', Panel: Pins } };
export const packedPins: WindowFeature = { name: 'pins', home: { place: 'top', Panel: PackedPins } };
