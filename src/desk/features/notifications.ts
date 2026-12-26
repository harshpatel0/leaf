import { deskDid } from '@/desk/activity';
import type { DeskFeature } from '@/desk/feature';
import type { DeskNotification } from '@/desk/format';
import { onNotificationsChanged } from '@/native/notifications';

import { answer, deskNotifications } from './readNotifications';

let latest: DeskNotification[] | null = null;

/** The phone's notifications, to see and answer. */
export const notifications: DeskFeature = {
  permission: 'notifications',
  watch: (changed) => {
    let reading = 0;
    const read = async () => {
      const mine = ++reading;
      const now = await deskNotifications().catch(() => []);
      // Asked again since, or stopped.
      if (mine !== reading) return;
      latest = now;
      changed();
    };
    const stop = onNotificationsChanged(() => void read());
    void read();
    return () => {
      stop();
      reading = -1;
      latest = null;
    };
  },
  join: (send) => {
    /** Each as JSON, by key; null before the first list. */
    let told: Map<string, string> | null = null;
    return () => {
      if (!latest) return;
      const before = told;
      const now = new Map(latest.map((n) => [n.key, JSON.stringify(n)]));
      const changed = latest.filter((n) => before?.get(n.key) !== now.get(n.key));
      if (before && changed.length === 0 && before.size === now.size) return;
      if (send({ t: 'notifications', order: [...now.keys()], changed })) told = now;
    };
  },
  hear: {
    answer: async (asked, { id, send }) => {
      const title = latest?.find((n) => n.key === asked.key)?.title;
      if (await answer(asked).catch(() => false)) {
        const about = title || 'a notification';
        return deskDid(id, asked.do === 'reply' ? `Replied to ${about}` : asked.do === 'dismiss' ? 'Cleared a notification' : `Answered ${about}`);
      }
      const gone = 'That notification has gone from your phone.';
      send({ t: 'notice', message: asked.do === 'reply' ? `Your reply wasn’t sent. ${gone}` : gone });
    },
  },
};
