import { useInstalledAppsStore } from '@/data/installedAppsStore';
import type { DeskAnswer, DeskNotification } from '@/desk/format';
import { pickedPlain, textOf } from '@/glance/sources';
import {
  dismissNotification,
  getActiveNotifications,
  getMessageNotifications,
  invokeNotificationAction,
  replyToNotification,
} from '@/native/notifications';

/** A chat's last few messages are enough to answer it. */
const MESSAGES = 5;

/** The phone's notifications worth seeing on a computer, newest first: not music, downloads, timers or Android's own. */
export async function deskNotifications(): Promise<DeskNotification[]> {
  const [active, chats] = await Promise.all([getActiveNotifications(), getMessageNotifications()]);
  const labels = new Map(useInstalledAppsStore.getState().apps.map((app) => [app.packageName, app.label]));
  const chatFor = new Map(chats.map((chat) => [chat.key, chat]));
  // A bundle's summary ("3 new emails") only repeats its children.
  const hasChild = new Set(active.filter((n) => !n.isGroupSummary).map((n) => n.packageName));
  return active
    .filter((n) => pickedPlain(n) && !(n.isGroupSummary && hasChild.has(n.packageName)))
    .map((n): DeskNotification => {
      const chat = chatFor.get(n.key);
      return {
        key: n.key,
        app: chat?.appLabel ?? labels.get(n.packageName) ?? n.packageName,
        title: chat?.title ?? n.title ?? '',
        text: textOf(n) ?? '',
        time: n.postTime,
        messages: chat?.messages.slice(-MESSAGES).map(({ sender, text, time }) => ({ sender, text: text ?? 'Photo or file', time })),
        canReply: chat?.canReply ?? false,
        actions: chat?.actions ?? [],
      };
    })
    .filter((n) => n.title || n.text)
    .sort((a, b) => b.time - a.time);
}

/** Does what was asked from a computer. False when that notification has gone. */
export function answer(asked: DeskAnswer): Promise<boolean> {
  if (asked.do === 'reply') return replyToNotification(asked.key, asked.text);
  if (asked.do === 'action') return invokeNotificationAction(asked.key, asked.index);
  if (asked.do === 'dismiss') return dismissNotification(asked.key);
  return Promise.resolve(false);
}
