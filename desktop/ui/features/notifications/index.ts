import { create } from 'zustand';

import type { DeskAnswer, DeskNotification } from '@/desk/format';

import type { WindowFeature } from '../../link/feature';
import { host, leads } from '../../link/host';
import { send } from '../../link/link';

import { Notifications } from './Notifications';

/** Newest first. Kept in memory only, and only while connected. */
export const useNotifications = create<{ list: DeskNotification[] }>()(() => ({ list: [] }));

/** Whether the phone's first list since connecting has come. What was already there isn't news. */
let heard = false;

function forget() {
  heard = false;
  useNotifications.setState({ list: [] });
}

function hear(order: string[], changed: DeskNotification[]) {
  const before = new Map(useNotifications.getState().list.map((n) => [n.key, n]));
  const now = new Map(before);
  for (const n of changed) now.set(n.key, n);
  useNotifications.setState({ list: order.flatMap((key) => now.get(key) ?? []) });
  if (leads && heard && !document.hasFocus()) changed.filter((n) => isNews(n, before.get(n.key))).forEach(popUp);
  heard = true;
}

/** Changed without anything new in it (a button came or went)? Then it's not news. */
const isNews = (n: DeskNotification, old?: DeskNotification) => !old || (n.time > old.time && (n.title !== old.title || n.text !== old.text));

const popUp = (n: DeskNotification) => void host.call('notify', { title: n.title ? `${n.app}: ${n.title}` : n.app, body: n.text });

/** Dismisses a notification on the phone, replies to it, or presses one of its buttons. The phone says so if it couldn't. */
export const answer = (asked: DeskAnswer): void => void send(asked);

export const notifications: WindowFeature = {
  name: 'notifications',
  hear: { notifications: ({ order, changed }) => hear(order, changed) },
  allowed: (may) => {
    if (!may.includes('notifications')) forget();
  },
  gone: forget,
  home: { place: 'left', permission: 'notifications', Panel: Notifications },
};
