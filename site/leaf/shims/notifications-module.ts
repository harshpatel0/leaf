import { later, nothing, now } from '../../../desktop/shims/none';
import { appOf } from '../made/apps';
import { native } from '../made/changes';
import { badges, chats, live, playing, press, reply, tellChats, waiting } from '../made/people';
import { launch } from '../phone/launch';

const drop = (key: string) => {
  chats.delete(key);
  waiting.delete(key);
  tellChats();
  return true;
};

export default native({
  hasNotificationAccess: later(true), setSmsCodes: nothing, getSmsCodes: now([]), getLiveNotifications: async () => live, getMediaNotifications: later([]),
  getActiveNotifications: async () => [...waiting.values()],
  getPackagesWithNotifications: async () => badges(),
  getAppFace: async (name: string) => ({ label: appOf(name)?.label ?? '', iconUri: appOf(name)?.iconUri ?? null }),
  getMessageNotifications: async () => [...chats.values()],
  replyToNotification: async (key: string, text: string) => reply(key, text),
  dismissNotification: async (key: string) => drop(key),
  openNotification: async (key: string) => {
    const one = chats.get(key) ?? waiting.get(key);
    return !!one && drop(key) && launch(one.packageName);
  },
  invokeNotificationAction: async (key: string) => drop(key),
  getMediaSessions: async () => playing(),
  mediaCommand: async (_: string, command: string, to: number | null) => (command === 'open' ? launch('made.up.music') : press(command, to)),
  mediaCustomAction: later(false),
});
