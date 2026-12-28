import { create } from 'zustand';

import { DOWNLOAD_PAGE } from '@/consts/links';

import type { WindowFeature } from '../../link/feature';
import { host, leads, type NewVersion, type UpdateChoices } from '../../link/host';
import { usePrefs } from '../../link/prefs';

import { UpdateToast } from './UpdateToast';
import { UpdatesChoice } from './UpdatesChoice';

const FIRST_MS = 20_000;
const OFTEN_MS = 24 * 3600_000;

interface Updates {
  /** Null until the Rust side has said. */
  choices: UpdateChoices | null;
  state: 'idle' | 'looking' | 'newest' | 'found' | 'getting';
  found: NewVersion | null;
  percent: number;
  /** What went wrong last. */
  why: string | null;
  /** You pressed Later. It's still in settings. */
  later: boolean;
}

export const useUpdates = create<Updates>()(() => ({ choices: null, state: 'idle', found: null, percent: 0, why: null, later: false }));

const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** `quietly`: nobody asked, so a failure isn't mentioned. */
export async function look(quietly = false): Promise<void> {
  const { state } = useUpdates.getState();
  if (state === 'looking' || state === 'getting') return;
  useUpdates.setState({ state: 'looking', why: null });
  try {
    const found = await host.call('look_for_update');
    useUpdates.setState({ state: found ? 'found' : 'newest', found });
  } catch (e) {
    const { found } = useUpdates.getState();
    useUpdates.setState({ state: found ? 'found' : 'idle', why: quietly ? null : words(e) });
  }
}

/** Installs it, or opens the page to get it from. */
export async function update(): Promise<void> {
  const { state, found } = useUpdates.getState();
  if (state !== 'found' || !found) return;
  if (!found.able) {
    await host.call('open_link', { url: DOWNLOAD_PAGE }).catch((e: unknown) => useUpdates.setState({ why: words(e) }));
    return;
  }
  useUpdates.setState({ state: 'getting', percent: 0, why: null });
  // When it works, LeafDesk closes and the new one opens.
  await host.call('update').catch((e: unknown) => useUpdates.setState({ state: 'found', why: words(e), later: false }));
}

/** A newer LeafDesk. The Rust side asks for it and installs it. */
export const updates: WindowFeature = {
  name: 'updates',
  start: () => {
    void host.call('update_choices').then((choices) => useUpdates.setState({ choices }), () => {});
    if (!leads) return;
    const quietly = () => void (usePrefs.getState().updates && look(true));
    setTimeout(quietly, FIRST_MS);
    setInterval(quietly, OFTEN_MS);
  },
  event: { update: ({ percent }) => useUpdates.setState({ percent }) },
  Settings: UpdatesChoice,
  Toast: UpdateToast,
};
