import { Images } from 'lucide-react-native';

import type { WindowFeature } from '../../link/feature';

import { Photos } from './Photos';
import { RecentPhotos } from './RecentPhotos';
import { forget, refresh, usePhotos } from './store';

/** The phone's photos and videos, to look at, play and copy. */
export const photos: WindowFeature = {
  name: 'photos',
  hear: {
    files: ({ allowed }) => {
      if (!allowed) forget();
      else if (usePhotos.getState().problem) void refresh();
    },
  },
  event: {
    locks: ({ locks }) => {
      if (locks.shut.includes('photos')) forget();
    },
  },
  gone: forget,
  allowed: (may) => {
    if (!may.includes('photos')) forget();
  },
  home: { place: 'right', wifi: true, lock: 'photos', permission: 'photos', Panel: RecentPhotos },
  page: { label: 'Photos', wifi: true, lock: 'photos', Icon: Images, permission: 'photos', Page: Photos },
};
