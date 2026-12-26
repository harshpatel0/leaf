import { Smartphone } from 'lucide-react-native';

import type { WindowFeature } from '../../link/feature';
import { host, leads } from '../../link/host';
import { usePrefs } from '../../link/prefs';

import { AppsPanel } from './AppsPanel';
import { IconChoice } from './IconChoice';
import { PhonePage } from './PhonePage';
import { forget, refresh, useApps } from './store';

/** Your phone's apps, as Leaf has them arranged, on the first page and on Phone. */
export const apps: WindowFeature = {
  name: 'apps',
  start: () => {
    if (leads && !usePrefs.getState().appsIcon) void host.call('show_apps_icon', { on: false }).catch(() => {});
  },
  hear: { changed: ({ what }) => what.includes('apps') && useApps.getState().has && void refresh() },
  gone: forget,
  home: { place: 'left', roomy: true, Panel: AppsPanel },
  page: { label: 'Phone', Icon: Smartphone, Page: PhonePage },
  Settings: IconChoice,
};
