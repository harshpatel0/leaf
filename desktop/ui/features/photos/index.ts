import { create } from 'zustand';

import type { DeskPhoto } from '@/desk/format';

import type { WindowFeature } from '../../link/feature';
import { ask } from '../../link/link';

import { Photos } from './Photos';

interface Shown {
  /** Newest first. Null until the first page is here. */
  list: DeskPhoto[] | null;
  /** Where the next page starts; null when that's all of them. */
  before: string | null;
  loading: boolean;
  problem: string | null;
  /** The photo that's open. */
  open: string | null;
}

const NOTHING: Shown = { list: null, before: null, loading: false, problem: null, open: null };

/** Kept in memory only, and only while connected. */
export const usePhotos = create<Shown>()(() => NOTHING);

/** Goes up when everything is forgotten, so an answer from before then is ignored. */
let round = 0;

function forget() {
  round++;
  pictures.clear();
  usePhotos.setState(NOTHING);
}

/** The next page, or the first. */
export async function more(): Promise<void> {
  const { loading, before, list } = usePhotos.getState();
  if (loading || (list && !before)) return;
  const now = round;
  usePhotos.setState({ loading: true, problem: null });
  try {
    const page = await ask('photos', before ? { before } : {});
    if (now !== round) return;
    const had = new Set(list?.map((p) => p.id));
    usePhotos.setState({ list: [...(list ?? []), ...page.items.filter((p) => !had.has(p.id))], before: page.before, loading: false });
  } catch (e) {
    if (now === round) usePhotos.setState({ loading: false, problem: (e as Error).message });
  }
}

/** Starts again from the newest. */
export function refresh(): void {
  forget();
  void more();
}

export const openPhoto = (id: string | null): void => usePhotos.setState({ open: id });

/** Pictures the phone has sent, and those on their way. */
const pictures = new Map<string, Promise<string>>();
const AT_ONCE = 4;
const waiting: (() => void)[] = [];
let going = 0;

async function turn<T>(work: () => Promise<T>): Promise<T> {
  if (going >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  else going++;
  try {
    return await work();
  } finally {
    // Its place goes straight to the next in line.
    const next = waiting.shift();
    if (next) next();
    else going--;
  }
}

/** A picture of a photo, no larger than `size` each way, to show. */
export function picture(photo: string, size: number): Promise<string> {
  const key = `${photo} ${size}`;
  const had = pictures.get(key);
  if (had) return had;
  const made = turn(() => ask('picture', { photo, size })).then((jpeg) => `data:image/jpeg;base64,${jpeg}`);
  pictures.set(key, made);
  // Worth another try next time.
  made.catch(() => pictures.delete(key));
  return made;
}

/** The phone's photos and videos, to look at and copy. */
export const photos: WindowFeature = {
  name: 'photos',
  hear: {
    files: ({ allowed }) => {
      if (!allowed) forget();
      else if (usePhotos.getState().problem) refresh();
    },
  },
  gone: forget,
  allowed: (may) => {
    if (!may.includes('photos')) forget();
  },
  page: { label: 'Photos', permission: 'photos', Page: Photos },
};
