import { FolderOpen } from 'lucide-react-native';

import type { WindowFeature } from '../../link/feature';
import { may, tell } from '../../link/link';

import { letGo } from './change';
import { Files } from './Files';
import { RecentFiles } from './RecentFiles';
import { forget, refresh, sendHere, useFiles } from './store';

/** The phone's files, to look through, copy and add to. Dropping files on the window sends them, whatever page is open. */
export const files: WindowFeature = {
  name: 'files',
  hear: {
    files: ({ allowed }) => {
      if (!allowed) forget();
      else if (useFiles.getState().problem) refresh();
    },
  },
  event: {
    locks: ({ locks }) => {
      if (locks.shut.includes('files')) forget();
    },
    dropped: () => {
      if (!may('files')) return tell('This computer can’t send files. You can change that on your phone, in Leaf’s settings under LeafDesk.');
      sendHere('dropped');
    },
    file: ({ file }) => {
      // Something you sent has arrived: it may belong in this list.
      if (file.toPhone && file.state === 'done' && useFiles.getState().items) refresh();
    },
  },
  gone: () => {
    forget();
    letGo();
  },
  allowed: (permissions) => {
    if (!permissions.includes('files')) forget();
  },
  home: { place: 'right', wifi: true, lock: 'files', permission: 'files', Panel: RecentFiles },
  page: { label: 'Files', wifi: true, lock: 'files', Icon: FolderOpen, permission: 'files', Page: Files },
};
