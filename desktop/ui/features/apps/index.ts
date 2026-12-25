import { LayoutGrid } from 'lucide-react-native';

import type { WindowFeature } from '../../link/feature';

import { Apps } from './Apps';
import { AppsPanel } from './AppsPanel';
import { forget, refresh, useApps } from './store';

/** Your phone's apps, as Leaf has them arranged. */
export const apps: WindowFeature = {
  name: 'apps',
  hear: { changed: ({ what }) => what.includes('apps') && useApps.getState().has && void refresh() },
  gone: forget,
  home: { place: 'left', roomy: true, Panel: AppsPanel },
  page: { label: 'Apps', narrow: true, Icon: LayoutGrid, Page: Apps },
};
