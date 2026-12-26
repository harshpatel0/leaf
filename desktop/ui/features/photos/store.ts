import { create } from 'zustand';

import type { DeskAlbum, DeskCopy, DeskPhoto } from '@/desk/format';

import { ask, may, tell } from '../../link/link';
import { forgetStills } from '../../link/stills';
import { askYou } from '../../parts/Asking';
import { problem } from '../transfers/take';

/** Photos the phone has more than once. `groups` is null while it's looking. */
export interface Copies {
  groups: DeskCopy[][] | null;
  problem: string | null;
}

interface Shown {
  albums: DeskAlbum[];
  /** The album that's open; null for all of them. */
  album: string | null;
  /** Newest first. Null until the first page is here. */
  list: DeskPhoto[] | null;
  /** Where the next page starts; null when that's all of them. */
  before: string | null;
  loading: boolean;
  /** Whether the phone has a bin for photos. Undefined: it has a Leaf that can't delete them. */
  bin?: boolean;
  /** Shown in place of the photos. */
  copies: Copies | null;
  problem: string | null;
}

const NOTHING: Shown = { albums: [], album: null, list: null, before: null, loading: false, copies: null, problem: null };

/** Kept in memory only, and only while connected. */
export const usePhotos = create<Shown>()(() => NOTHING);

/** The newest few, for the first page. */
export const useRecentPhotos = create<{ list: DeskPhoto[]; bin?: boolean }>()(() => ({ list: [] }));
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
    usePhotos.setState({ list: [...(list ?? []), ...page.items.filter((p) => !had.has(p.id))], before: page.before, bin: page.bin, loading: false });
  } catch (e) {
    if (now === round) usePhotos.setState({ loading: false, problem: (e as Error).message });
  }
}

export function openAlbum(album: string | null): void {
  round++;
  usePhotos.setState({ album, list: null, before: null, loading: false, copies: null, problem: null });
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
  if (page && now === round) useRecentPhotos.setState({ list: page.items.slice(0, FEW), bin: page.bin });
}

/** Copying a long video takes the phone a while. */
const WITHIN = 10 * 60_000;

function allowed(): boolean {
  if (may('organise')) return true;
  tell('Your phone doesn’t let this computer change files. You can allow it there, in Leaf’s settings under LeafDesk: “Change files”.');
  return false;
}

/** Has the phone compare them all. */
export async function findCopies(): Promise<void> {
  const mine: Copies = { groups: null, problem: null };
  usePhotos.setState({ copies: mine });
  let found: Copies;
  try {
    found = { groups: await ask('copies', {}, WITHIN), problem: null };
  } catch (e) {
    found = { groups: null, problem: (e as Error).message };
  }
  // Closed, or looked for again, while the phone was at it.
  if (usePhotos.getState().copies === mine) usePhotos.setState({ copies: found });
}

export const closeCopies = (): void => usePhotos.setState({ copies: null });

/** Asks you first. `what`: as the question says it. `then`: as they go, before they're off the page. */
export function removePhotos(ids: string[], what: string, then?: () => void): void {
  if (ids.length === 0 || !allowed()) return;
  const bin = usePhotos.getState().bin ?? useRecentPhotos.getState().bin;
  const one = ids.length === 1;
  const where = bin ? `${one ? 'It goes' : 'They go'} to the bin on your phone, and ${one ? 'is' : 'are'} gone for good after 30 days.` : `${one ? 'It’s' : 'They’re'} deleted from your phone for good, and can’t be brought back.`;
  askYou(`Delete ${what}?`, where, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => void removeNow(ids, then) },
  ]);
}

async function removeNow(ids: string[], then?: () => void) {
  const now = round;
  try {
    await ask('deletePhotos', { photos: ids }, WITHIN);
  } catch (e) {
    problem(e);
    // Some may have gone.
    if (now === round && ids.length > 1) void (usePhotos.getState().copies ? findCopies() : refresh());
    return;
  }
  if (now !== round) return;
  then?.();
  const gone = new Set(ids);
  const left = <P extends DeskPhoto>(list: P[]) => list.filter((p) => !gone.has(p.id));
  usePhotos.setState(({ list, copies }) => ({
    list: list && left(list),
    copies: copies?.groups ? { ...copies, groups: copies.groups.map(left).filter((group) => group.length > 1) } : copies,
  }));
  useRecentPhotos.setState(({ list }) => ({ list: left(list) }));
  tell(ids.length === 1 ? 'Deleted from your phone.' : `Deleted ${ids.length} from your phone.`);
  void loadRecent();
  const albums = await ask('albums', {}).catch(() => null);
  if (albums && now === round) usePhotos.setState({ albums });
}

/** Puts a copy of a photo in an album. Where it was, it stays. */
export async function addToAlbum(photo: string, { id, name }: DeskAlbum): Promise<void> {
  if (!allowed()) return;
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
