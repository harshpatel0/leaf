import { create } from 'zustand';

import type { DeskAlbum, DeskPhoto } from '@/desk/format';

import { ask, may, tell } from '../../link/link';
import { forgetStills } from '../../link/stills';
import { problem } from '../transfers/take';

interface Shown {
  albums: DeskAlbum[];
  /** The album that's open; null for all of them. */
  album: string | null;
  /** Newest first. Null until the first page is here. */
  list: DeskPhoto[] | null;
  /** Where the next page starts; null when that's all of them. */
  before: string | null;
  loading: boolean;
  problem: string | null;
}

const NOTHING: Shown = { albums: [], album: null, list: null, before: null, loading: false, problem: null };

/** Kept in memory only, and only while connected. */
export const usePhotos = create<Shown>()(() => NOTHING);

/** The newest few, for the first page. */
export const useRecentPhotos = create<{ list: DeskPhoto[] }>()(() => ({ list: [] }));
const FEW = 9;

/** Goes up when what's shown changes to something else, so an answer from before then is ignored. */
let round = 0;

export function forget() {
  round++;
  forgetStills();
  usePhotos.setState(NOTHING);
  useRecentPhotos.setState({ list: [] });
}

/** The next page, or the first. */
export async function more(): Promise<void> {
  const { loading, before, list, album } = usePhotos.getState();
  if (loading || (list && !before)) return;
  const now = round;
  usePhotos.setState({ loading: true, problem: null });
  try {
    const page = await ask('photos', { ...(before ? { before } : null), ...(album ? { album } : null) });
    if (now !== round) return;
    const had = new Set(list?.map((p) => p.id));
    usePhotos.setState({ list: [...(list ?? []), ...page.items.filter((p) => !had.has(p.id))], before: page.before, loading: false });
  } catch (e) {
    if (now === round) usePhotos.setState({ loading: false, problem: (e as Error).message });
  }
}

export function openAlbum(album: string | null): void {
  round++;
  usePhotos.setState({ album, list: null, before: null, loading: false, problem: null });
  void more();
}

/** Starts again from the newest. */
export async function refresh(): Promise<void> {
  openAlbum(usePhotos.getState().album);
  const now = round;
  // The first question asks you on the phone if it must; this one needn't say so as well.
  const albums = await ask('albums', {}).catch(() => null);
  if (albums && now === round) usePhotos.setState({ albums });
}

export async function loadRecent(): Promise<void> {
  const now = round;
  const page = await ask('photos', {}).catch(() => null);
  if (page && now === round) useRecentPhotos.setState({ list: page.items.slice(0, FEW) });
}

/** Copying a long video takes the phone a while. */
const WITHIN = 10 * 60_000;

/** Puts a copy of a photo in an album. Where it was, it stays. */
export async function addToAlbum(photo: string, { id, name }: DeskAlbum): Promise<void> {
  if (!may('organise')) return tell('Your phone doesn’t let this computer change files. You can allow it there, in Leaf’s settings under LeafDesk: “Change files”.');
  const now = round;
  try {
    const added = await ask('addToAlbum', { photos: [photo], album: id }, WITHIN);
    tell(added > 0 ? `Added to ${name}. It’s still where it was, too.` : `It’s in ${name} already.`);
    if (added === 0) return;
    const albums = await ask('albums', {}).catch(() => null);
    if (!albums || now !== round) return;
    // All photos has it twice now.
    if (usePhotos.getState().album === null) void refresh();
    else usePhotos.setState({ albums });
  } catch (e) {
    problem(e);
  }
}
