import { create } from 'zustand';

import type { WindowFeature } from '../../link/feature';
import { need, needFast } from '../../link/direct';
import { host, type Transfer } from '../../link/host';
import { useLink } from '../../link/link';

import { forgetFetched } from './drag';
import { ended, problem } from './take';
import { TakingChoice } from './TakingChoice';
import { Dragged } from './Dragged';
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

const SEND = { chosen: 'send_files', dropped: 'send_dropped', copied: 'send_copied' } as const;

/** Sends files to a folder on the phone, or its downloads: ones you're asked to choose, that you dropped on the window, or that you copied on this computer. */
export async function sendFiles(from: keyof typeof SEND, folder?: string): Promise<void> {
  const { phone } = useLink.getState();
  if (!phone || !(await needFast())) return;
  // You may take your time choosing.
  const done = need('sending');
  await host.call(SEND[from], { phone, folder }).catch(problem);
  done();
}

/** Files on their way, either direction. Photos and Files both use it. */
export const transfers: WindowFeature = {
  name: 'transfers',
  event: { file: ({ file }) => heard(file) },
  gone: forgetFetched,
  Toast: Transfers,
  Over: Dragged,
  Settings: TakingChoice,
};
