import type { DeskCardKind } from '@/desk/cards/kind';

import { external } from './external';
import { timer } from './timer';
import { todo } from './todo';

/** All it needs is its own data. */
const simple: DeskCardKind = {};

/**
 * The card types a computer draws in full. What one needs from the phone itself (what's playing, where it is) it asks for with
 * src/desk/calls.ts. Only `android` is left out: a widget is drawn by Android, on the phone.
 */
const KINDS: Record<string, DeskCardKind | undefined> = {
  app: external,
  pack: external,
  calendar: simple,
  calculator: simple,
  converter: simple,
  countdown: simple,
  dictionary: simple,
  duckduckgo: simple,
  flight: simple,
  google: simple,
  gps: simple,
  media: simple,
  messagereminders: simple,
  news: simple,
  no: simple,
  notes: simple,
  pocket: simple,
  popcorn: simple,
  remote: external,
  screentime: simple,
  sports: simple,
  stocks: simple,
  stopwatch: simple,
  timer,
  todo,
  traffic: simple,
  transtrack: simple,
  weather: simple,
  websearch: simple,
  wikipedia: simple,
  worldtime: simple,
  youtube: simple,
};

export const kindOf = (type: string): DeskCardKind | undefined => (Object.hasOwn(KINDS, type) ? KINDS[type] : undefined);

/** Hears about every kind's extra content. */
export function watchExtras(changed: () => void): () => void {
  const stops = [...new Set(Object.values(KINDS))].flatMap((kind) => kind?.extra?.watch(changed) ?? []);
  return () => stops.forEach((stop) => stop());
}
