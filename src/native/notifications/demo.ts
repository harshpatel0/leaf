import type { ImageSourcePropType } from 'react-native';
import type { NativeActiveNotification, NativeLiveNotification, NativeMessageNotification } from 'notifications-module';

/**
 * Demo mode (Settings -> About): fake notifications for recording clips and screenshots, so nothing real is on screen.
 * `index.ts` serves these instead of asking Android while the switch is on. Built fresh on each call so times stay "just now".
 */
const MIN = 60_000;

const AVATARS = [require('../../../assets/demo/chat-flowers.jpg'), require('../../../assets/demo/chat-cat.jpg'), require('../../../assets/demo/chat-hike.jpg')];
const AVATAR_PREFIX = 'demo:avatar:';

/** What to draw for a chat's picture: a demo chat's bundled avatar, or the real file the notification came with. */
export function chatPicture(iconUri: string): ImageSourcePropType {
  return iconUri.startsWith(AVATAR_PREFIX) ? AVATARS[Number(iconUri.slice(AVATAR_PREFIX.length))] : { uri: iconUri };
}

/** Chats cleared in demo mode (dismiss / swipe right) stay gone until demo mode is switched off and on. */
export const demoDismissed = new Set<string>();

export function demoChats(): NativeMessageNotification[] {
  const now = Date.now();
  const chat = (
    key: string,
    packageName: string,
    appLabel: string,
    title: string,
    isGroup: boolean,
    avatar: number,
    mins: number,
    messages: [string | null, string][],
  ): NativeMessageNotification => ({
    key,
    packageName,
    appLabel,
    title,
    isGroup,
    postTime: now - mins * MIN,
    iconUri: `${AVATAR_PREFIX}${avatar}`,
    messages: messages.map(([sender, text], i) => ({ sender, text, time: now - (mins - i * 0.3) * MIN, mime: null, uri: null })),
    canReply: true,
    actions: [],
  });
  return [
    chat('demo:mum', 'com.whatsapp', 'WhatsApp', 'Mum', false, 0, 12, [['Mum', 'Are you coming Sunday?'], ['Mum', 'I’m making lasagne 🍝']]),
    chat('demo:flat', 'com.whatsapp', 'WhatsApp', 'Flat 4B', true, 1, 6, [['Sam', 'Anyone grabbed the milk?'], ['Priya', 'On my way back from the shops']]),
    chat('demo:alex', 'com.google.android.apps.messaging', 'Messages', 'Alex', false, 2, 2, [['Alex', 'Dinner at 7?']]),
  ].filter((c) => !demoDismissed.has(c.key));
}

export function demoLive(): NativeLiveNotification[] {
  const now = Date.now();
  return [
    {
      key: 'demo:delivery',
      packageName: 'com.ubercab.eats',
      appLabel: 'Delivery',
      title: 'Your order is on the way',
      text: 'Arriving in 8 min',
      subText: null,
      postTime: now - 5 * MIN,
      when: now + 8 * MIN,
      usesChronometer: false,
      chronometerCountDown: false,
      category: 'progress',
      isPromoted: false,
      progress: 65,
      progressMax: 100,
      progressIndeterminate: false,
      segments: null,
      iconUri: null,
      actions: [],
    },
    {
      key: 'demo:timer',
      packageName: 'com.google.android.deskclock',
      appLabel: 'Clock',
      title: 'Timer',
      text: null,
      subText: null,
      postTime: now - MIN,
      when: now + 4 * MIN,
      usesChronometer: true,
      chronometerCountDown: true,
      category: 'alarm',
      isPromoted: false,
      progress: null,
      progressMax: null,
      progressIndeterminate: false,
      segments: null,
      iconUri: null,
      actions: [],
    },
  ];
}

/** A verification code and a parcel: what the At a Glance code and parcel sources look for. */
export function demoActive(): NativeActiveNotification[] {
  const now = Date.now();
  const base = { subText: null, isOngoing: false, category: null, progress: null, progressMax: null, progressIndeterminate: false, liveUpdateExtras: {} };
  return [
    { ...base, key: 'demo:code', packageName: 'com.google.android.apps.messaging', title: 'Commonwealth Bank', text: 'Your verification code is 482 913. Don’t share it.', postTime: now - 2 * MIN },
    { ...base, key: 'demo:missed', packageName: 'com.google.android.dialer', title: 'Missed call', text: 'Dad', category: 'missed_call', postTime: now - 7 * MIN },
    { ...base, key: 'demo:parcel', packageName: 'au.com.auspost.android', title: 'Parcel out for delivery', text: 'Your parcel will arrive today between 1 and 4pm', postTime: now - 20 * MIN },
  ];
}
