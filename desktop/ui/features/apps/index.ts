import { Smartphone } from 'lucide-react-native';

import type { DeskApps } from '@/desk/format';

import type { WindowFeature } from '../../link/feature';
import { host, leads } from '../../link/host';
import { usePrefs } from '../../link/prefs';

import { AppsPanel } from './AppsPanel';
import { IconChoice } from './IconChoice';
import { keepIcons } from './icons';
import { PhonePage } from './PhonePage';
import { forget, refresh, useApps } from './store';

/** Your phone's apps, as Leaf has them arranged, on the first page and on Phone. */
export const apps: WindowFeature = {
  name: 'apps',
  start: () => {
    if (!leads) return;
    keepIcons();
    const { appsIcon, appsTaskbar } = usePrefs.getState();
    if (!appsIcon) void host.call('show_apps_icon', { on: false }).catch(() => {});
    if (host.windows && appsTaskbar) void host.call('show_apps_taskbar', { on: true }).catch(() => {});
  },
  hear: { changed: ({ what }) => what.includes('apps') && useApps.getState().has && void refresh() },
  clear: forget,
  keep: () => useApps.getState().has,
  restore: (kept) => {
    if (kept && typeof kept === 'object' && 'apps' in kept) useApps.setState({ has: kept as DeskApps });
  },
  home: { place: 'left', roomy: true, Panel: AppsPanel },
  page: { label: 'Phone', Icon: Smartphone, Page: PhonePage },
  Settings: IconChoice,
};
