import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { runCall } from '@/desk/calls';
import { answering, type DeskFeature } from '@/desk/feature';
import type { DeskChange } from '@/desk/format';
import { onMediaChanged, onNotificationsChanged } from '@/native/notifications';
import { onFeedChanged } from '@/native/transtrack';

/** How often each has changed since Leaf started. */
const count: Record<DeskChange, number> = { notifications: 0, media: 0, transtrack: 0, apps: 0 };

/** What cards on a computer ask the phone itself, and word of when to ask again. */
export const phoneCalls: DeskFeature = {
  watch: (changed) => {
    const heard = (what: DeskChange) => () => {
      count[what]++;
      changed();
    };
    const stops = [
      onNotificationsChanged(heard('notifications')),
      onMediaChanged(heard('media')),
      onFeedChanged(heard('transtrack')),
      useInstalledAppsStore.subscribe((now, before) => now.apps !== before.apps && heard('apps')()),
    ];
    return () => stops.forEach((stop) => stop());
  },
  join: (send) => {
    let told = { ...count };
    return () => {
      const what = (Object.keys(count) as DeskChange[]).filter((key) => count[key] !== told[key]);
      if (what.length > 0 && send({ t: 'changed', what })) told = { ...count };
    };
  },
  hear: { ask: answering({ call: ({ name, args }, { may }) => runCall(name, args, may) }) },
};
