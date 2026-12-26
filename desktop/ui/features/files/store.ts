import { create } from 'zustand';

import type { DeskFile } from '@/desk/format';

import { fetching } from '../../link/fetching';
import { ask, may } from '../../link/link';
import { forgetStills } from '../../link/stills';
import { kindOf } from '../../parts/kinds';
import { sendFiles } from '../transfers';

/** A file, and where it is in the phone's shared storage. */
export interface Placed extends DeskFile {
  path: string;
}

export type SortBy = 'name' | 'time' | 'size' | 'kind';

/** Instead of a path: files from anywhere, newest first. Not a name a folder can have. */
export const RECENT = '/recent';

interface Shown {
  /** The folder that's open. `''` is the top. */
  path: string;
  /** Null until it's here. */
  items: Placed[] | null;
  /** There's too much in it to list. */
  more: boolean;
  problem: string | null;
  back: string[];
  forward: string[];
  /** By path. */
  chosen: ReadonlySet<string>;
  /** Only names with this in them. */
  search: string;
}

interface Look {
  sort: SortBy;
  /** From Z, from the newest, from the largest. */
  backwards: boolean;
  grid: boolean;
}

const EMPTY: Pick<Shown, 'items' | 'more' | 'problem' | 'chosen' | 'search'> = { items: null, more: false, problem: null, chosen: new Set(), search: '' };
const NOTHING: Shown = { ...EMPTY, path: '', back: [], forward: [] };

/** Kept in memory only, and only while connected. */
export const useFiles = create<Shown>()(() => NOTHING);
export const useFilesLook = create<Look>()(() => ({ sort: 'name', backwards: false, grid: false }));
/** The newest few, for the first page. */
export const useRecentFiles = create<{ list: Placed[] }>()(() => ({ list: [] }));

let latest = 0;

/** Folders as they last were, to show while the phone is asked again. */
const seen = new Map<string, Pick<Shown, 'items' | 'more'>>();
const MOST_SEEN = 100;

export function forget() {
  latest++;
  seen.clear();
  forgetStills();
  useFiles.setState(NOTHING);
  useRecentFiles.setState({ list: [] });
}

const inFolder = async (path: string) => {
  if (path === RECENT) return { items: await ask('recent', {}), more: false };
  const { items, more } = await ask('folder', { path });
  return { items: items.map((item) => ({ ...item, path: path ? `${path}/${item.name}` : item.name })), more };
};

async function load(path: string): Promise<void> {
  const now = ++latest;
  const done = fetching(useFiles.getState().items ? 'Checking this folder for changes…' : 'Fetching this folder…');
  try {
    const found = await inFolder(path);
    if (now !== latest) return;
    seen.delete(path);
    seen.set(path, found);
    if (seen.size > MOST_SEEN) seen.delete(seen.keys().next().value!);
    useFiles.setState({ ...found, problem: null });
  } catch (e) {
    if (now === latest) useFiles.setState({ items: null, problem: (e as Error).message });
  } finally {
    done();
  }
}

export function openFolder(path: string): void {
  const { path: from, back, items } = useFiles.getState();
  useFiles.setState({ ...EMPTY, ...seen.get(path), path, ...(path !== from && { back: [...back, from], forward: [] }), ...(path === from && { items }) });
  void load(path);
}

export function goBack(): void {
  const { path, back, forward } = useFiles.getState();
  const to = back.at(-1);
  if (to === undefined) return;
  useFiles.setState({ ...EMPTY, ...seen.get(to), path: to, back: back.slice(0, -1), forward: [path, ...forward] });
  void load(to);
}

export function goForward(): void {
  const { path, back, forward } = useFiles.getState();
  const [to, ...rest] = forward;
  if (to === undefined) return;
  useFiles.setState({ ...EMPTY, ...seen.get(to), path: to, back: [...back, path], forward: rest });
  void load(to);
}

export const parentOf = (path: string): string | null => (path === '' ? null : path === RECENT ? '' : path.split('/').slice(0, -1).join('/'));

export const refresh = (): void => void load(useFiles.getState().path);

const COMPARE: Record<SortBy, (a: DeskFile, b: DeskFile) => number> = {
  name: () => 0,
  time: (a, b) => a.time - b.time,
  size: (a, b) => a.size - b.size,
  kind: (a, b) => kindOf(a).localeCompare(kindOf(b)),
};

/** What's listed: folders first, then in the order asked for. Names sort as a person would sort them. */
export function listed(items: Placed[], search: string, { sort, backwards }: Look): Placed[] {
  const wanted = search.trim().toLowerCase();
  const way = backwards ? -1 : 1;
  const byName = (a: DeskFile, b: DeskFile) => a.name.localeCompare(b.name, 'en-AU', { numeric: true });
  return items
    .filter((item) => item.name.toLowerCase().includes(wanted))
    .sort((a, b) => Number(b.folder) - Number(a.folder) || way * (COMPARE[sort](a, b) || byName(a, b)));
}

export async function loadRecent(): Promise<void> {
  const list = await ask('recent', {}).catch(() => null);
  if (list && may('files')) useRecentFiles.setState({ list: list.slice(0, 8) });
}

/** Where things sent to the phone go: the folder that's open. */
export const sendHere = (from: 'chosen' | 'dropped' | 'copied'): void => {
  const { path } = useFiles.getState();
  void sendFiles(from, path === RECENT ? undefined : path || undefined);
};
