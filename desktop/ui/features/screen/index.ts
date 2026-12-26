import { create } from 'zustand';

import type { DeskApp } from '@/desk/format';

import { isShut, unlock, useGuard } from '../../link/guard';
import type { WindowFeature } from '../../link/feature';
import { helps, needFast } from '../../link/direct';
import { host, leads, type ScreenPhone } from '../../link/host';
import { tell, useLink } from '../../link/link';
import { usePrefs } from '../../link/prefs';
import { lookNow } from '../look';

import { ScreenButton } from './ScreenButton';
import { QUALITY, ScreenChoices } from './ScreenChoices';
import { Setup } from './Setup';

export type Kind = 'window' | 'screen' | 'desktop';

/** One of the phone's apps. */
export type Opening = Pick<DeskApp, 'app' | 'name' | 'icon'>;

/** An app's own window, the first time: about as big as a phone. */
const PHONE = { width: 420, height: 820 };

interface Finding {
  /** Setting it up, or choosing which phone. */
  open: boolean;
  /** What it's for. */
  kind: Kind;
  /** To open once it's there. */
  app: Opening | null;
  /** Starting adb takes a moment the first time. */
  busy: boolean;
  phones: ScreenPhone[];
}

export const useFinding = create<Finding>()(() => ({ open: false, kind: 'screen', app: null, busy: false, phones: [] }));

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
  const { screen, appSizes } = usePrefs.getState();
  const { kind, app } = useFinding.getState();
  if (!phone) return;
  close();
  const alone = kind === 'window' && app ? { package: app.app, name: app.name, icon: app.icon ?? null, ...(appSizes[app.app] ?? PHONE) } : null;
  // With only one app here, the phone is still yours to use.
  const { size, rate } = QUALITY[screen.quality];
  const target = { phone, hardware: chosen.hardware, name: chosen.name, desktop: kind !== 'screen', app: app?.app ?? null, alone, size, rate, sound: screen.sound, dark: screen.dark && !alone, look: lookNow() };
  try {
    await host.call('open_screen', { target });
    if (host.window === 'apps') void host.call('hide_tray');
  } catch (e) {
    tell(String(e));
  }
}

/** The phone says where its debugging answers a moment after WiFi Direct opens, if it's on. */
const DEBUGGING_MS = 8000;

async function lookFor(within: number): Promise<ScreenPhone | null> {
  const until = Date.now() + within;
  for (;;) {
    const found = sure(await look());
    if (found || Date.now() > until) return found;
    await new Promise((again) => setTimeout(again, 1000));
  }
}

/** Setting it up takes more room and time than the window with only the apps has: LeafDesk itself does that, then opens what you pressed. */
const toMain = new BroadcastChannel('leafdesk.open');
if (leads) toMain.onmessage = ({ data }: MessageEvent<{ kind: Kind; app: Opening | null }>) => void openScreen(data.kind, data.app);

async function handOver(kind: Kind, app: Opening | null) {
  await host.call('open_main');
  toMain.postMessage({ kind, app });
}

/** Opens the phone's screen, a desktop of its own with an app in it if one's given, or an app in a window to itself, or what's needed to set that up. */
export async function openScreen(kind: Kind, app: Opening | null = null): Promise<void> {
  if (useFinding.getState().busy) return;
  // An app's own window asks by itself, when those have a lock of their own.
  const asksItself = kind === 'window' && useGuard.getState().locks.on.includes('apps');
  if (!asksItself && isShut('screen') && !(await unlock('screen'))) return;
  useFinding.setState({ busy: true, kind, app });
  try {
    const found = sure(await look()) ?? (helps() && (await needFast()) ? await lookFor(DEBUGGING_MS) : null);
    if (found) await show(found);
    else if (host.window === 'apps') await handOver(kind, app);
    // Setting it up is about the whole screen.
    else if (!isShut('screen') || (await unlock('screen'))) useFinding.setState({ open: true });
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
