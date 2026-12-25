import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';

import { useDeskStore } from '@/desk/store';
import { ensureNotificationPermission } from '@/utils/timerAlarm';

const CHANNEL_ID = 'leaf-desk';
const PREFIX = 'leaf-desk-files-';

async function post(id: string, name: string) {
  if (!(await ensureNotificationPermission())) return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, { name: 'LeafDesk', importance: Notifications.AndroidImportance.HIGH });
  await Notifications.scheduleNotificationAsync({
    identifier: PREFIX + id,
    content: { title: `Let ${name} use your files?`, body: 'Tap to answer in Leaf. Say no if this isn’t you.' },
    trigger: { channelId: CHANNEL_ID },
  });
}

/**
 * A computer wants to use photos or files, and that's yours to allow, on the phone: each time LeafDesk is on, or for good. The answer
 * is given on the LeafDesk screen, which a locked phone won't open.
 */
export function watchFilesAsking(): void {
  let before = new Set<string>();
  useDeskStore.subscribe(({ computers }) => {
    const asking = new Map(computers.filter((c) => c.files === 'asking').map((c) => [c.id, c.name]));
    // Notifications off? The screen still asks.
    for (const [id, name] of asking) if (!before.has(id)) post(id, name).catch(() => {});
    for (const id of before) if (!asking.has(id)) Notifications.dismissNotificationAsync(PREFIX + id).catch(() => {});
    before = new Set(asking.keys());
  });
  Notifications.addNotificationResponseReceivedListener(({ notification }) => {
    if (notification.request.identifier.startsWith(PREFIX)) router.navigate('/desk');
  });
}
