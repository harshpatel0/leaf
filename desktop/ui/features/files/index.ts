import { create } from 'zustand';

import type { DeskFile } from '@/desk/format';

import type { WindowFeature } from '../../link/feature';
import { ask, may, tell } from '../../link/link';
import { sendFiles } from '../transfers';

import { Files } from './Files';

interface Shown {
  /** The folder that's open, within the phone's shared storage. `''` is the top. */
  path: string;
  /** Null until it's here. */
  items: DeskFile[] | null;
  /** There's too much in it to list. */
  more: boolean;
  problem: string | null;
}

const NOTHING: Shown = { path: '', items: null, more: false, problem: null };

/** Kept in memory only, and only while connected. */
export const useFiles = create<Shown>()(() => NOTHING);

let latest = 0;

function forget() {
  latest++;
  useFiles.setState(NOTHING);
}

/** Folders first, then by name as a person would sort them. */
const inOrder = (a: DeskFile, b: DeskFile) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name, 'en-AU', { numeric: true });

export async function openFolder(path: string): Promise<void> {
  const now = ++latest;
  useFiles.setState({ ...NOTHING, path });
  try {
    const { items, more } = await ask('folder', { path });
    if (now === latest) useFiles.setState({ items: items.sort(inOrder), more });
  } catch (e) {
    if (now === latest) useFiles.setState({ problem: (e as Error).message });
  }
}

/** The phone's files, to look through, copy and add to. Dropping files on the window sends them, whatever page is open. */
export const files: WindowFeature = {
  name: 'files',
  hear: {
    files: ({ allowed }) => {
      const { problem, path } = useFiles.getState();
      if (!allowed) forget();
      else if (problem) void openFolder(path);
    },
  },
  event: {
    dropped: () => {
      if (!may('files')) return tell('This computer can’t send files. You can change that on your phone, in Leaf’s settings under LeafDesk.');
      const { path } = useFiles.getState();
      sendFiles('dropped', path || undefined);
    },
    file: ({ file }) => {
      const { path, items } = useFiles.getState();
      // Something you sent has arrived: it may belong in this list.
      if (file.toPhone && file.state === 'done' && items) void openFolder(path);
    },
  },
  gone: forget,
  allowed: (permissions) => {
    if (!permissions.includes('files')) forget();
  },
  page: { label: 'Files', permission: 'files', Page: Files },
};
