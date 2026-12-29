import type { DeskChange } from '@/desk/format';
import type { NativeMessageNotification } from '@/native/notifications';

import { ask, connected, tell, useLink, way } from '../ui/link/link';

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

/** When the phone last said each was different. */
const news = new Map<DeskChange, number>();

/** The phone says these are different now. */
export function changed(what: DeskChange[]): void {
  what.forEach((one) => news.set(one, Date.now()));
  what.forEach((one) => listeners.get(one)?.forEach((listener) => listener()));
}

/**
 * Leaf's cards ask as if it cost nothing, some every other second. Over Bluetooth the last answer is given again: for `forMs`, or
 * once there's news `of` it, for `atLeastMs`. `anew` has the next one asked for, such as after a button was pressed.
 */
export function sparing<T>(get: () => Promise<T>, { of, forMs, atLeastMs }: { of: DeskChange[]; forMs: number; atLeastMs: number }) {
  let last: { at: number; phone: string | null; answer: Promise<T> } | null = null;
  return {
    get: (): Promise<T> => {
      const now = Date.now();
      const { phone } = useLink.getState();
      if (last && way() === 'bluetooth' && last.phone === phone) {
        const { at } = last;
        if (now - at < (of.some((what) => (news.get(what) ?? 0) >= at) ? atLeastMs : forMs)) return last.answer;
      }
      const asked = { at: now, phone, answer: get() };
      last = asked;
      // Not what went wrong, though.
      asked.answer.catch(() => {
        if (last === asked) last = null;
      });
      return asked.answer;
    },
    anew: () => void (last = null),
  };
}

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

/**
 * In the tray's Leaf, apps open here in windows of their own, and At a Glance has the chats LeafDesk is sent (ui/tray/launcher/mirror.ts).
 * Elsewhere none of this is set, and the shims answer as they always have.
 */
export const takenOver: {
  launch?: (app: string) => boolean;
  chats?: {
    list: () => NativeMessageNotification[];
    reply: (key: string, text: string) => boolean;
    dismiss: (key: string) => void;
  };
} = {};
