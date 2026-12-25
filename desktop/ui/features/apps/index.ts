import { Smartphone } from 'lucide-react-native';

import type { WindowFeature } from '../../link/feature';

import { AppsPanel } from './AppsPanel';
import { PhonePage } from './PhonePage';
import { forget, refresh, useApps } from './store';

/** Your phone's apps, as Leaf has them arranged, on the first page and on Phone. */
export const apps: WindowFeature = {
  name: 'apps',
  hear: { changed: ({ what }) => what.includes('apps') && useApps.getState().has && void refresh() },
  gone: forget,
  home: { place: 'left', roomy: true, Panel: AppsPanel },
  page: { label: 'Phone', Icon: Smartphone, Page: PhonePage },
};
