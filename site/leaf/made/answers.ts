/** What the calendar and the location stand-ins (desktop/shims) ask for by name. */
import { launch } from '../phone/launch';

import { pkg } from './apps';

const HOUR = 3_600_000;
const event = (id: string, title: string, day: number, from: number, hours: number, location: string | null = null) => {
  const start = new Date().setHours(0, 0, 0, 0) + day * 24 * HOUR + from * HOUR;
  return { id, title, startDate: new Date(start), endDate: new Date(start + hours * HOUR), allDay: false, location, calendarId: 'mine' };
};
const EVENTS = [
  event('swim', 'Swim with Jo', 0, 7, 1, 'Beach pool'), event('lunch', 'Lunch with Mia', 0, 12.5, 1, 'The bakery'), event('film', 'Film night', 0, 19, 2.5),
  event('dentist', 'Dentist', 1, 9.5, 0.5), event('call', 'Call Nan', 2, 17, 0.5), event('market', 'Markets', 3, 8, 2),
];

const ANSWERS: Record<string, (...args: never[]) => unknown> = {
  'calendar.permission': () => ({ granted: true, canAskAgain: true }),
  'calendar.list': () => [{ id: 'mine', title: 'Mine', color: '#7cc4a4' }],
  'calendar.events': (_: string[], from: number, to: number) => EVENTS.filter((one) => +one.endDate > from && +one.startDate < to),
  'calendar.open': () => launch(pkg('Calendar')),
  'location.permission': () => ({ granted: false, canAskAgain: false }),
  'location.fix': () => null,
  'location.name': () => [],
};

/** For the cards that show where you are and which word it is (rest.ts). */
export function foundYou(): void {
  const word = { word: 'magari', pos: 'adv', roman: '', ipa: '/maˈɡa.ri/', gloss: 'if only; I wish', matched: 'word', more: ['maybe, perhaps'] };
  Object.assign(ANSWERS, {
    'location.permission': () => ({ granted: true, canAskAgain: true }),
    'location.name': () => [{ street: 'Harbour Street', district: 'Harbour', city: 'Perth' }],
    'dictionary.packs': () => [{ language: 'Italian', words: 98_000, bytes: 21_000_000, builtAt: Date.now(), modified: '' }],
    'dictionary.pick': () => word,
    'dictionary.search': () => [word],
  });
}

export const answer = async (name: string, args: unknown[]): Promise<unknown> => ANSWERS[name]?.(...(args as never[])) ?? null;
