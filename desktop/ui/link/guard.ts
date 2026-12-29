import { create } from 'zustand';

import { host, type Area, type Guard } from './host';
import { tell } from './link';

/** What's locked, and where LeafDesk's keys are. The Rust side decides; this only shows it (src-tauri/src/locks.rs). */
export const useGuard = create<Guard>()(() => ({ locks: { on: [], shut: [] }, method: 'your password', unable: null, unprotected: false }));

export const isShut = (area: Area | undefined, { locks }: Guard = useGuard.getState()): boolean => area !== undefined && locks.shut.includes(area);

export async function lookAgain(): Promise<void> {
  useGuard.setState(await host.call('guard'));
}

/** Asks that it's you. False when you said no, or it couldn't: then it says why. */
export async function unlock(area: Area): Promise<boolean> {
  return host.call('unlock', { area }).catch((e: unknown) => {
    tell(String(e));
    return false;
  });
}

/** Asks that it's you too, whichever way it's switched. */
export async function setLock(area: Area, on: boolean): Promise<void> {
  await host.call('set_lock', { area, on }).catch((e: unknown) => tell(String(e)));
}
