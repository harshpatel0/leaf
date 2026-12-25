import type { DeskChange } from '@/desk/format';

import { ask, connected, tell } from '../ui/link/link';

import { absent } from './none';

/** A native module's answers, had from the phone (src/desk/calls.ts there): Leaf's card code can't tell the difference. */
export const call = async <T,>(name: string, ...args: unknown[]): Promise<T> => (await ask('call', { name, args })) as T;

/** For what's done on the phone's own screen, and answers at once whether it could be. */
export function onPhone(name: string, ...args: unknown[]): boolean {
  if (!connected()) {
    tell('Your phone isn’t connected.');
    return false;
  }
  call<unknown>(name, ...args).then(
    () => tell('Opened on your phone.'),
    (e: Error) => tell(`${e.message}.`),
  );
  return true;
}

const EVENTS: Record<string, DeskChange | undefined> = {
  onNotificationsChanged: 'notifications',
  onMediaChanged: 'media',
  onFeedChanged: 'transtrack',
  onPackagesChanged: 'apps',
};
const listeners = new Map<DeskChange, Set<() => void>>();

/** The phone says these are different now. */
export const changed = (what: DeskChange[]): void => what.forEach((one) => listeners.get(one)?.forEach((listener) => listener()));

/** As `absent`, for a module that has events the phone passes on. */
export function present<T extends object>(answers: T) {
  return {
    ...absent(answers),
    addListener(event: string, listener: () => void) {
      const what = EVENTS[event];
      const all = (what && listeners.get(what)) ?? new Set();
      if (what) listeners.set(what, all.add(listener));
      return { remove: () => void all.delete(listener) };
    },
  };
}
