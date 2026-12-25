import { create } from 'zustand';

import { isShut, unlock } from '../../link/guard';
import type { WindowFeature } from '../../link/feature';
import { host, type ScreenPhone } from '../../link/host';
import { tell, useLink } from '../../link/link';
import { usePrefs } from '../../link/prefs';
import { lookNow } from '../look';

import { ScreenButton } from './ScreenButton';
import { QUALITY, ScreenChoices } from './ScreenChoices';
import { Setup } from './Setup';

export type Kind = 'screen' | 'desktop';

interface Finding {
  /** Setting it up, or choosing which phone. */
  open: boolean;
  /** What it's for. */
  kind: Kind;
  /** Starting adb takes a moment the first time. */
  busy: boolean;
  phones: ScreenPhone[];
}

export const useFinding = create<Finding>()(() => ({ open: false, kind: 'screen', busy: false, phones: [] }));

export const close = () => useFinding.setState({ open: false });

/** Which it's sure to be: the only one, or the one with this phone's name. */
function sure(phones: ScreenPhone[]): ScreenPhone | null {
  const ready = phones.filter((p) => p.state === 'ready');
  if (ready.length === 1 && phones.length === 1) return ready[0];
  const { phones: paired, phone } = useLink.getState();
  const name = paired.find((p) => p.id === phone)?.name;
  const named = ready.filter((p) => p.name === name);
  return named.length === 1 ? named[0] : null;
}

export async function look(): Promise<ScreenPhone[]> {
  const phones = await host.call('screen_phones');
  useFinding.setState({ phones });
  return phones;
}

export async function show(chosen: ScreenPhone): Promise<void> {
  const { phone } = useLink.getState();
  const { screen } = usePrefs.getState();
  const { kind } = useFinding.getState();
  if (!phone) return;
  close();
  const { size, rate } = QUALITY[screen.quality];
  const target = { phone, hardware: chosen.hardware, name: chosen.name, desktop: kind === 'desktop', size, rate, sound: screen.sound, dark: screen.dark, look: lookNow() };
  await host.call('open_screen', { target }).catch((e: unknown) => tell(String(e)));
}

/** Opens the phone's screen or a desktop of its own, or what's needed to set that up. */
export async function openScreen(kind: Kind): Promise<void> {
  if (useFinding.getState().busy) return;
  if (isShut('screen') && !(await unlock('screen'))) return;
  useFinding.setState({ busy: true, kind });
  try {
    const found = sure(await look());
    if (found) await show(found);
    else useFinding.setState({ open: true });
  } catch (e) {
    tell(String(e));
  }
  useFinding.setState({ busy: false });
}

/** The phone's screen or a desktop on it, in a window of its own (ui/screen). It goes through Android's debugging, not Leaf. */
export const screen: WindowFeature = {
  name: 'screen',
  event: {
    locks: ({ locks }) => {
      if (locks.shut.includes('screen')) close();
    },
  },
  gone: close,
  Tool: ScreenButton,
  Over: Setup,
  Settings: ScreenChoices,
};
