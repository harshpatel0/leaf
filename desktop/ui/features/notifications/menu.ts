import { AppWindow, MonitorSmartphone, PictureInPicture2, Smartphone } from 'lucide-react-native';

import type { DeskNotification } from '@/desk/format';

import { isShut, unlock } from '../../link/guard';
import { fast, useLink } from '../../link/link';
import { pictureAt } from '../../link/pictures';
import { openMenu, type AppLabel } from '../../parts/Menu';
import type { Mouse } from '../../parts/mouse';
import { openScreen } from '../screen';

import { answer } from '.';

/** The phone's screen, with the notification itself opened on it. */
async function openAndCast({ key }: DeskNotification) {
  // Nothing opens on the phone if you say no here.
  if (isShut('screen') && !(await unlock('screen'))) return;
  answer({ t: 'answer', key, do: 'open' });
  await openScreen('screen');
}

/** Where a notification can be opened, for a right click on it. The words in its reply box keep the menu they have. */
export function notificationMenu(event: Mouse, n: DeskNotification): void {
  if (n.package === undefined || (event.nativeEvent.target as Element).closest('input, textarea')) return;
  const { package: app, app: name, icon } = n;
  // Over Bluetooth its icon would take too long.
  const named = (before: string, after?: string): AppLabel => ({ before, icon: fast(useLink.getState()) ? pictureAt(icon) : undefined, name, after });
  openMenu(event, [
    { label: 'Open on your phone', Icon: Smartphone, onPress: () => answer({ t: 'answer', key: n.key, do: 'open' }) },
    ...(app
      ? [
          { label: named('Open in'), Icon: PictureInPicture2, onPress: () => void openScreen('window', { app, name, icon }) },
          { label: named('Open', 'and cast your phone'), Icon: MonitorSmartphone, onPress: () => void openAndCast(n) },
          { label: named('Open', 'in your Android Desktop'), Icon: AppWindow, onPress: () => void openScreen('desktop', { app, name, icon }) },
        ]
      : []),
  ]);
}
