import { create } from 'zustand';

import type { WindowFeature } from '../../link/feature';
import { host, type Transfer } from '../../link/host';
import { useLink } from '../../link/link';

import { ended, problem } from './take';
import { TakingChoice } from './TakingChoice';
import { Transfers } from './Transfers';

/** Newest first: those under way, and those that finished since you last cleared them. */
export const useTransfers = create<{ list: Transfer[] }>()(() => ({ list: [] }));

/** How long one that went well stays in the list. */
const SHOWN_MS = 12_000;

function heard(file: Transfer) {
  if (file.state === 'done') setTimeout(() => useTransfers.setState(({ list }) => ({ list: list.filter((t) => t.id !== file.id) })), SHOWN_MS);
  if (!file.toPhone && !isGoing(file)) ended(file.id, file.state === 'done');
  useTransfers.setState(({ list }) => {
    const others = list.filter((t) => t.id !== file.id);
    if (file.state === 'stopped') return { list: others };
    return { list: others.length === list.length ? [file, ...list] : list.map((t) => (t.id === file.id ? file : t)) };
  });
}

export const isGoing = ({ state }: Transfer): boolean => state === 'waiting' || state === 'moving';

export const clearFinished = (): void => useTransfers.setState(({ list }) => ({ list: list.filter(isGoing) }));

/** Sends files to a folder on the phone, or its downloads: ones you're asked to choose, or that you dropped on the window. */
export function sendFiles(from: 'chosen' | 'dropped', folder?: string): void {
  const { phone } = useLink.getState();
  if (phone) host.call(from === 'chosen' ? 'send_files' : 'send_dropped', { phone, folder }).catch(problem);
}

/** Files on their way, either direction. Photos and Files both use it. */
export const transfers: WindowFeature = {
  name: 'transfers',
  event: { file: ({ file }) => heard(file) },
  Over: Transfers,
  Settings: TakingChoice,
};
