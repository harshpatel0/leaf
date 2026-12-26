import { create } from 'zustand';

import type { DeskAnswer, DeskNotification } from '@/desk/format';

import { oneOfEach } from '@/utils/oneOfEach';

import type { WindowFeature } from '../../link/feature';
import { host, leads, type Popped } from '../../link/host';
import { send, tell, useLink } from '../../link/link';
import { openPage } from '../../pages';

import { Notifications } from './Notifications';

/** Newest first. Kept in memory only, and only while connected. */
export const useNotifications = create<{ list: DeskNotification[]; /** The one whose reply box wants the keys. */ writing: string | null }>()(() => ({ list: [], writing: null }));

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
  takeAway([...popped].filter((key) => !order.includes(key)));
  if (leads && heard && !document.hasFocus()) changed.filter((n) => isNews(n, before.get(n.key))).forEach(popUp);
  heard = true;
}

/** Changed without anything new in it (a button came or went)? Then it's not news. */
const isNews = (n: DeskNotification, old?: DeskNotification) => !old || (n.time > old.time && (n.title !== old.title || n.text !== old.text));

/** Those this computer has shown as its own, by key. */
const popped = new Set<string>();

function popUp(n: DeskNotification) {
  const { phone } = useLink.getState();
  if (!phone) return;
  popped.add(n.key);
  const { key, app, title, text: body, messages } = n;
  // A chat can be from a few people.
  const sender = messages?.at(-1)?.sender;
  host
    .call('notify', { pop: { phone, key, app, title, body: sender && sender !== title && !body.startsWith(sender) ? `${sender}: ${body}` : body, picture: n.picture ?? n.icon ?? null, icon: !n.picture, person: !!messages && !!n.picture, reply: n.canReply ? `Reply to ${title || app}` : null, actions: oneOfEach(n.actions) } })
    .catch((e: unknown) => console.error(e));
}

/** They were dealt with on the phone. While it's only out of reach they stay, as it's often back in a moment. */
function takeAway(keys: string[]) {
  const { phone } = useLink.getState();
  keys.forEach((key) => popped.delete(key));
  if (leads && phone && keys.length > 0) host.call('unnotify', { phone, keys }).catch((e: unknown) => console.error(e));
}

/** What you did with one of the computer's own. */
async function onPopped(phone: string, key: string, did: Popped) {
  if (!leads) return;
  if (did.do === 'open' || did.do === 'write') {
    openPage(null);
    useNotifications.setState({ writing: did.do === 'write' ? key : null });
    return;
  }
  const sent = phone === useLink.getState().phone && (await send({ t: 'answer', key, ...did }));
  if (sent) return;
  // The window is likely put away, so it's said where you'll see it.
  const why = 'Your phone isn’t connected.';
  tell(did.do === 'reply' ? `Your reply wasn’t sent. ${why}` : why);
  void host.call('notify', { pop: { phone, key: 'unsent', app: 'LeafDesk', title: did.do === 'reply' ? 'Your reply wasn’t sent' : 'That didn’t work', body: why, picture: null, icon: false, person: false, reply: null, actions: [] } });
}

/** Dismisses a notification on the phone, replies to it, or presses one of its buttons. The phone says so if it couldn't. */
export const answer = (asked: DeskAnswer): void => void send(asked);

export const notifications: WindowFeature = {
  name: 'notifications',
  hear: { notifications: ({ order, changed }) => hear(order, changed) },
  allowed: (may) => {
    if (!may.includes('notifications')) forget();
  },
  event: { popped: ({ phone, key, did }) => void onPopped(phone, key, did) },
  gone: forget,
  home: { place: 'left', permission: 'notifications', Panel: Notifications },
};
