import type { NativeMediaSession } from '@/native/notifications';

import { later, nothing, now } from './none';
import { call, present, sparing, takenOver } from './phone';

const MEDIA = { of: ['media', 'notifications'], forMs: 15_000, atLeastMs: 4000 } satisfies Parameters<typeof sparing>[1];
const sessions = sparing(async () => (await call<NativeMediaSession[]>('media.sessions')).map((s) => ({ ...s, capturedAt: Date.now() - s.capturedAt, device: 'Your phone' })), MEDIA);
const notes = sparing(() => call('media.notes'), MEDIA);

/** A button's answer shows at once: what's asked next, once it has been pressed, is new. */
async function press<T>(name: string, ...args: unknown[]): Promise<T> {
  try {
    return await call<T>(name, ...args);
  } finally {
    sessions.anew();
    notes.anew();
  }
}

/** What the media and reminder cards need. The notifications themselves have a page of their own (ui/features/notifications). */
export default present({
  setSmsCodes: nothing, getSmsCodes: now([]), getActiveNotifications: later([]), getPackagesWithNotifications: later([]), getAppFace: later({ label: '', iconUri: null }),
  getLiveNotifications: later([]), getMessageNotifications: async () => takenOver.chats?.list() ?? [],
  replyToNotification: async (key: string, text: string) => takenOver.chats?.reply(key, text) ?? false,
  dismissNotification: async (key: string) => (takenOver.chats?.dismiss(key), !!takenOver.chats),
  hasNotificationAccess: () => call('notifications.access'),
  openNotification: (key: string) => call('notifications.open', key),
  invokeNotificationAction: (key: string, index: number) => press('media.press', key, index),
  getMediaSessions: sessions.get,
  getMediaNotifications: notes.get,
  mediaCustomAction: (session: string, action: string) => press('media.custom', session, action),
  mediaCommand: (session: string, command: string, argument: number | null) => press('media.command', session, command, argument),
});
