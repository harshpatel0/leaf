import { useMemo } from 'react';
import { create } from 'zustand';

import type { DeskApp, DeskApps } from '@/desk/format';

import { ask, connected, tell } from '../../link/link';
import { usePrefs } from '../../link/prefs';
import { openScreen } from '../screen';

export const useApps = create<{ has: DeskApps | null; problem: string | null }>()(() => ({ has: null, problem: null }));

export const forget = (): void => useApps.setState({ has: null, problem: null });

/** The apps with these names, leaving out any that aren't there. */
export function useThose(): (names: string[]) => DeskApp[] {
  const { has } = useApps();
  return useMemo(() => {
    const byName = new Map(has?.apps.map((app) => [app.app, app]));
    return (names) => names.flatMap((name) => byName.get(name) ?? []);
  }, [has]);
}

const plain = (words: string) => words.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Those with that in their name, and first those that start with it. */
export function find(apps: DeskApp[], search: string): { wanted: string; found: DeskApp[] } {
  const wanted = plain(search.trim());
  const starts = ({ name }: DeskApp) => Number(plain(name).startsWith(wanted));
  return { wanted, found: wanted ? apps.filter(({ name }) => plain(name).includes(wanted)).sort((a, b) => starts(b) - starts(a)) : [] };
}

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function refresh(): Promise<void> {
  try {
    const has = await ask('apps', {});
    if (connected()) useApps.setState({ has, problem: null });
  } catch (e) {
    if (connected()) useApps.setState({ problem: why(e) });
  }
}

export type Where = 'screen' | 'desktop' | 'phone';

/** `where`: as you've chosen, unless it's said. A web app has only Leaf to open it. */
export function openApp({ app, name, web }: DeskApp, where: Where = usePrefs.getState().opensIn): void {
  if (!web && where !== 'phone') return void openScreen(where, app);
  ask('openApp', { app }).then(
    () => tell(`Opened ${name} on your phone.`),
    (e: unknown) => tell(`${why(e)}.`),
  );
}
