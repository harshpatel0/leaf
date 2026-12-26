import { useMemo } from 'react';
import { create } from 'zustand';

import type { DeskApp, DeskApps } from '@/desk/format';

import { host } from '../../link/host';
import { ask, connected, tell } from '../../link/link';
import { usePrefs } from '../../link/prefs';
import { openScreen } from '../screen';

export const useApps = create<{ has: DeskApps | null; problem: string | null }>()(() => ({ has: null, problem: null }));

export const forget = (): void => useApps.setState({ has: null, problem: null });

/** The apps with these names, leaving out any that aren't there. */
export function useThose(): (names: string[]) => DeskApp[] {
  const { has } = useApps();
  return useMemo(() => {
    const byName = new Map([...(has?.apps ?? []), ...(has?.tucked ?? [])].map((app) => [app.app, app]));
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

export type Where = 'window' | 'screen' | 'desktop' | 'phone';

/** The window with only the apps in it (ui/tray/AppsApp.tsx) is for opening them in windows of their own, whatever you've chosen for the rest. */
export const onlyApps = host.window === 'apps';

/** `where`: as you've chosen, unless it's said. A web app or a shortcut has only Leaf to open it. */
export function openApp(opening: DeskApp, where: Where = onlyApps ? 'window' : usePrefs.getState().opensIn): void {
  const { app, name, web } = opening;
  if (!web && where !== 'phone') return void openScreen(where, opening);
  ask('openApp', { app }).then(
    () => tell(`Opened ${name} on your phone.`),
    (e: unknown) => tell(`${why(e)}.`),
  );
}
