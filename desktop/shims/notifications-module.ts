import type { NativeMediaSession } from '@/native/notifications';

import { later, nothing, now } from './none';
import { call, present } from './phone';

/** What the media and reminder cards need. The notifications themselves have a page of their own (ui/features/notifications). */
export default present({
  setSmsCodes: nothing, getSmsCodes: now([]), getActiveNotifications: later([]), getPackagesWithNotifications: later([]), getAppFace: later({ label: '', iconUri: null }),
  getLiveNotifications: later([]), getMessageNotifications: later([]), replyToNotification: later(false), dismissNotification: later(false),
  hasNotificationAccess: () => call('notifications.access'),
  openNotification: (key: string) => call('notifications.open', key),
  invokeNotificationAction: (key: string, index: number) => call('media.press', key, index),
  getMediaSessions: async () => (await call<NativeMediaSession[]>('media.sessions')).map((s) => ({ ...s, capturedAt: Date.now() - s.capturedAt, device: 'Your phone' })),
  getMediaNotifications: () => call('media.notes'),
  mediaCustomAction: (session: string, action: string) => call('media.custom', session, action),
  mediaCommand: (session: string, command: string, argument: number | null) => call('media.command', session, command, argument),
});
