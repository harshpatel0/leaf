import { create } from 'zustand';

import type { DeskFileRef } from '@/desk/format';

import type { WindowFeature } from '../../link/feature';
import { host, type Transfer } from '../../link/host';
import { tell, useLink } from '../../link/link';

import { Transfers } from './Transfers';

/** Newest first: those under way, and those that finished since you last cleared them. */
export const useTransfers = create<{ list: Transfer[] }>()(() => ({ list: [] }));

function heard(file: Transfer) {
  useTransfers.setState(({ list }) => {
    const others = list.filter((t) => t.id !== file.id);
    if (file.state === 'stopped') return { list: others };
    return { list: others.length === list.length ? [file, ...list] : list.map((t) => (t.id === file.id ? file : t)) };
  });
}

export const isGoing = ({ state }: Transfer): boolean => state === 'waiting' || state === 'moving';

export const clearFinished = (): void => useTransfers.setState(({ list }) => ({ list: list.filter(isGoing) }));

const problem = (e: unknown) => tell(`${e instanceof Error ? e.message : String(e)}.`);

/** Copies a file from the phone to this computer's downloads. */
export function getFile(what: DeskFileRef): void {
  const { phone } = useLink.getState();
  if (phone) host.call('get_file', { phone, what }).catch(problem);
}

/** Sends files to a folder on the phone, or its downloads: ones you're asked to choose, or that you dropped on the window. */
export function sendFiles(from: 'chosen' | 'dropped', folder?: string): void {
  const { phone } = useLink.getState();
  if (phone) host.call(from === 'chosen' ? 'send_files' : 'send_dropped', { phone, folder }).catch(problem);
}

/** Files on their way, either direction. Photos and Files both use it. */
export const transfers: WindowFeature = {
  name: 'transfers',
  event: { file: ({ file }) => heard(file) },
  Above: Transfers,
};
