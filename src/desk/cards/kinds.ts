import type { DeskCardKind } from '@/desk/cards/kind';

import { external } from './external';
import { timer } from './timer';
import { todo } from './todo';

/** All it needs is its own data. */
const simple: DeskCardKind = {};

/**
 * The card types a computer draws in full. Left out on purpose: those that need the phone itself, or show other apps'
 * content (android, gps, screentime, messagereminders, media, pocket, transtrack, dictionary, calendar).
 */
const KINDS: Record<string, DeskCardKind | undefined> = {
  app: external,
  calculator: simple,
  converter: simple,
  countdown: simple,
  duckduckgo: simple,
  flight: simple,
  google: simple,
  news: simple,
  no: simple,
  notes: simple,
  popcorn: simple,
  remote: external,
  sports: simple,
  stocks: simple,
  stopwatch: simple,
  timer,
  todo,
  traffic: simple,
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
