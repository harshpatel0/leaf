import { applicationId } from 'expo-application';

import { useInstalledAppsStore } from '@/data/installedAppsStore';
import type { DeskAnswer, DeskNotification } from '@/desk/format';
import { iconOf } from '@/desk/features/apps';
import { pickedPlain, textOf } from '@/glance/sources';
import {
  dismissNotification,
  getActiveNotifications,
  getAppFace,
  getMessageNotifications,
  invokeNotificationAction,
  replyToNotification,
} from '@/native/notifications';

/** A chat's last few messages are enough to answer it. */
const MESSAGES = 5;

/** Those are all it can give. */
const onDisk = (uri: string | null | undefined) => (uri?.startsWith('file:') ? uri : undefined);

/** The phone's notifications worth seeing on a computer, newest first: not music, downloads, timers or Android's own. */
export async function deskNotifications(): Promise<DeskNotification[]> {
  const [active, chats] = await Promise.all([getActiveNotifications(), getMessageNotifications()]);
  const apps = new Map(useInstalledAppsStore.getState().apps.map((app) => [app.packageName, app]));
  const chatFor = new Map(chats.map((chat) => [chat.key, chat]));
  // A bundle's summary ("3 new emails") only repeats its children.
  const hasChild = new Set(active.filter((n) => !n.isGroupSummary).map((n) => n.packageName));
  const shown = active.filter((n) => pickedPlain(n) && !(n.isGroupSummary && hasChild.has(n.packageName)));
  const others = [...new Set(shown.map((n) => n.packageName))].filter((name) => !apps.has(name));
  const faces = new Map(await Promise.all(others.map(async (name) => [name, await getAppFace(name)] as const)));
  return shown
    .map((n): DeskNotification => {
      const chat = chatFor.get(n.key);
      const app = apps.get(n.packageName);
      const face = faces.get(n.packageName);
      return {
        key: n.key,
        app: chat?.appLabel ?? app?.label ?? face?.label ?? n.packageName,
        package: app && !app.webApp && app.packageName !== applicationId ? app.packageName : null,
        title: chat?.title ?? n.title ?? '',
        text: textOf(n) ?? '',
        time: n.postTime,
        icon: onDisk(app ? iconOf(app) : face?.iconUri),
        picture: onDisk(chat?.iconUri),
        messages: chat?.messages.slice(-MESSAGES).map(({ sender, text, time }) => ({ sender, text: text ?? 'Photo or file', time })),
        canReply: chat?.canReply ?? false,
        actions: chat?.actions ?? [],
      };
    })
    .filter((n) => n.title || n.text)
    .sort((a, b) => b.time - a.time);
}

/** Does what was asked from a computer, but for opening one, which may have to wait. False when that notification has gone. */
export function answer(asked: Exclude<DeskAnswer, { do: 'open' }>): Promise<boolean> {
  if (asked.do === 'reply') return replyToNotification(asked.key, asked.text);
  if (asked.do === 'action') return invokeNotificationAction(asked.key, asked.index);
  if (asked.do === 'dismiss') return dismissNotification(asked.key);
  return Promise.resolve(false);
}
