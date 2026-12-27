/** How the phone is set for each of Leaf's clips (tools/demo-phone/leaf.js), with `?film=` and the clip's name. */
import type { WidgetType } from '@/data/rootStore';
import { useRootStore } from '@/data/rootStore';
import { useTilesStore } from '@/data/tilesStore';
import { useUiStore } from '@/data/uiStore';
import { useWellbeingStore } from '@/data/wellbeingStore';

import { pkg } from './apps';
import { card, CARDS, drawer } from './cards';
import { chats, live, plain, saysHello, waiting } from './people';

const MIN = 60_000;
const kept = (type: WidgetType, collapsed: boolean) => ({ ...CARDS.find((one) => one.type === type)!, collapsed });
const task = (id: string, text: string) => ({ id, text, done: false });

/** As fields of a live notification that says nothing special. */
const LIVE = { subText: null, isPromoted: true, progress: null, progressMax: null, progressIndeterminate: false, segments: null, usesChronometer: false, chronometerCountDown: false, category: 'progress', iconUri: null, actions: [] };

export function setFor(clip: string, now = Date.now()): void {
  useUiStore.setState({ theme: 'dark', surfaceStyle: 'glass', accent: '#8FD3FF', pinnedStripOnRoot: false });
  useTilesStore.setState({
    drawers: [
      drawer('social', 'Social', 'social', ['WhatsApp', 'Instagram', 'Reddit', 'Gmail', 'Photos', 'News', 'Messages']),
      drawer('watch', 'Watch & listen', 'entertainment', ['Spotify', 'YouTube', 'Netflix', 'Goodreads', 'Steam', 'Recorder']),
      drawer('work', 'Work', 'briefcase', ['Files', 'Calendar', 'Gmail', 'Figma', 'Calculator']),
      drawer('out', 'Out & about', 'favorites', ['Maps', 'TransTrack', 'Uber Eats', 'Strava']),
      drawer('money', 'Money & shops', 'shopping', ['Bank', 'Wallet', 'Amazon']),
    ],
  });
  // In place of any limit, so the wait is short and the words are few.
  useWellbeingStore.setState({ limits: { [pkg('Instagram')]: { mode: 'gentle', minutes: 0, waitSeconds: 4, windowMinutes: 2 } } });
  useRootStore.setState({
    cards: [
      kept('countdown', true), kept('worldtime', true), kept('screentime', false), kept('weather', true),
      card('todo', 6, { lists: [{ id: 'l1', name: 'Shopping list', items: [task('b', 'Sourdough'), task('c', 'Mangoes'), task('d', 'Birthday candles')] }], list: 0 }),
    ],
  });
  waiting.clear();
  chats.clear();
  if (clip === 'root') {
    live.push({ ...LIVE, key: 'eats', packageName: pkg('Uber Eats'), appLabel: 'Uber Eats', title: 'Your order is on the way', text: 'Arriving in 8 min', subText: 'Noodle House', postTime: now - 4 * MIN, when: now, progress: 65, progressMax: 100 });
  }
  if (clip === 'glance' || clip === 'pause') {
    const code = plain('Messages', 'Bank', 'Your code is 482 913', 1);
    waiting.set(code.key, code);
  }
  if (clip === 'glance') saysHello('Alex', 'Dinner at 7?');
}
