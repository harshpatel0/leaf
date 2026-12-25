import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';

import { useDeskStore } from '@/desk/store';
import type { DeskComputer } from '@/native/desk';
import { ensureNotificationPermission } from '@/utils/timerAlarm';

const CHANNEL_ID = 'leaf-desk';
const PREFIX = 'leaf-desk-';

/** What a computer can ask of you. `now`: it's asking. */
const ASKS: { id: string; now: (computer: DeskComputer) => boolean; title: (name: string) => string; body: string }[] = [
  { id: 'files', now: (c) => c.files === 'asking', title: (name) => `Let ${name} use your files?`, body: 'Tap to answer in Leaf. Say no if this isn’t you.' },
  { id: 'wifi', now: (c) => c.wantsWifi, title: (name) => `${name} wants to use WiFi`, body: 'It’s faster than Bluetooth. Tap to turn it on in Leaf, but not in a public place.' },
];

async function post(identifier: string, title: string, body: string) {
  if (!(await ensureNotificationPermission())) return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, { name: 'LeafDesk', importance: Notifications.AndroidImportance.HIGH });
  await Notifications.scheduleNotificationAsync({ identifier, content: { title, body }, trigger: { channelId: CHANNEL_ID } });
}

/**
 * A computer wants something that's yours to allow, on the phone. The answer is given on the LeafDesk screen, which a locked
 * phone won't open.
 */
export function watchAsking(): void {
  let before = new Set<string>();
  useDeskStore.subscribe(({ computers }) => {
    const asking = new Set<string>();
    for (const computer of computers) {
      for (const { id, now, title, body } of ASKS) {
        if (!now(computer)) continue;
        const key = `${PREFIX}${id}-${computer.id}`;
        asking.add(key);
        // Notifications off? The screen still asks.
        if (!before.has(key)) post(key, title(computer.name), body).catch(() => {});
      }
    }
    for (const key of before) if (!asking.has(key)) Notifications.dismissNotificationAsync(key).catch(() => {});
    before = asking;
  });
  Notifications.addNotificationResponseReceivedListener(({ notification }) => {
    if (notification.request.identifier.startsWith(PREFIX)) router.navigate('/desk');
  });
}
