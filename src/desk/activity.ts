import { create } from 'zustand';

import type { DeskDoing, DeskMoving } from '@/native/desk';

/** What a computer last did stays up for this long. */
const LASTS_MS = 60_000;
/** The same again within this isn't news: typing in a note is an edit every moment. */
const AGAIN_MS = 5_000;

export interface Moving {
  name: string;
  /** From the phone. Otherwise it's on its way here. */
  sending: boolean;
  done: number;
  size: number;
}

/** What each connected computer is doing, by its id, for At a Glance (src/glance/desk.ts). Never saved. */
export interface DeskActivity {
  /** When it connected. */
  since: Record<string, number>;
  did: Record<string, { text: string; at: number }>;
  /** Files on their way, by a number of each one's own. */
  moving: Record<string, Record<number, Moving>>;
  /** It has the phone's screen open, a desktop on it, or some of its apps. */
  screens: Record<string, 'phone' | 'desktop' | 'app'>;
  /** The last text that came from a computer. */
  copied: { text: string; from: string; at: number } | null;
}

export const useDeskActivity = create<DeskActivity>()(() => ({ since: {}, did: {}, moving: {}, screens: {}, copied: null }));

const only = <T>(all: Record<string, T>, ids: string[]): Record<string, T> => Object.fromEntries(Object.entries(all).filter(([id]) => ids.includes(id)));

/** Who's connected now. What the others were doing is over. */
export function setConnected(ids: string[]): void {
  useDeskActivity.setState(({ since, did, moving, screens }) => ({
    since: Object.fromEntries(ids.map((id) => [id, since[id] ?? Date.now()])),
    did: only(did, ids),
    moving: only(moving, ids),
    screens: only(screens, ids),
  }));
}

/** Says what a computer has just done, in a few words. */
export function deskDid(id: string, text: string): void {
  const at = Date.now();
  const { since, did: before } = useDeskActivity.getState();
  if (!since[id] || (before[id]?.text === text && at - before[id].at < AGAIN_MS)) return;
  useDeskActivity.setState(({ did }) => ({ did: { ...did, [id]: { text, at } } }));
  setTimeout(() => {
    const { did } = useDeskActivity.getState();
    if (did[id]?.at === at) useDeskActivity.setState({ did: only(did, Object.keys(did).filter((other) => other !== id)) });
  }, LASTS_MS);
}

export function setDeskScreen(id: string, view: 'phone' | 'desktop' | 'app' | null): void {
  useDeskActivity.setState(({ screens }) => {
    const { [id]: _, ...others } = screens;
    return { screens: view ? { ...others, [id]: view } : others };
  });
}

export const deskCopied = (from: string, text: string): void => useDeskActivity.setState({ copied: { text, from, at: Date.now() } });

const files = (count: number) => (count === 1 ? 'a file' : `${count} files`);

const DOING: Record<DeskDoing['what'], (count: number) => string> = {
  photos: () => 'Showing your photos',
  files: () => 'Showing your files',
  play: () => 'Playing something from your phone',
  folder: () => 'Made a folder',
  rename: () => 'Renamed a file',
  move: (count) => `Moved ${files(count)}`,
  copy: (count) => `Copied ${files(count)}`,
  delete: (count) => `Deleted ${files(count)}`,
  deletePhotos: (count) => (count === 1 ? 'Deleted a photo' : `Deleted ${count} photos`),
  picture: () => 'Copied a picture, ready to paste',
  album: (count) => (count === 1 ? 'Added a photo to an album' : `Added ${count} photos to an album`),
};

/** Something it did with photos or files, which the native side deals with. */
export const hearDoing = ({ computer, what, count }: DeskDoing): void => deskDid(computer, DOING[what](count));

/** A file on its way, or that has just arrived or stopped. */
export function hearMoving({ computer, transfer, name: given, sending, done, size, state }: DeskMoving): void {
  if (!useDeskActivity.getState().since[computer]) return;
  // One from a computer has whatever name it gave.
  const name = given.split(/[\\/]/).pop()?.slice(0, 100) || 'a file';
  // Each side numbers its own.
  const key = sending ? transfer : -1 - transfer;
  useDeskActivity.setState(({ moving }) => {
    const { [key]: _, ...others } = moving[computer] ?? {};
    return { moving: { ...moving, [computer]: state === 'going' ? { ...others, [key]: { name, sending, done, size } } : others } };
  });
  if (state === 'done') deskDid(computer, `${sending ? 'Sent' : 'Received'} ${name}`);
}
