import { useEffect } from 'react';
import { create } from 'zustand';

import { host, type DirectState } from './host';
import { connected, fast, tell, useLink, way } from './link';
import { usePrefs } from './prefs';

interface Direct {
  /** With the phone that's shown. */
  state: DirectState;
  /** The last try didn't work. */
  failed: boolean;
  /** Why this computer can't. Undefined until it has been looked into, null when it can. */
  unable: string | null | undefined;
  /** You've been here lately, or something's playing. Nobody looking is no reason to use the phone's battery. */
  active: boolean;
  /** You asked for it in place of Bluetooth, from the phone's menu. */
  kept: boolean;
  /** Bytes a second, from the phone and to it. Null while it isn't on. */
  speed: { down: number; up: number } | null;
}

export const useDirect = create<Direct>()(() => ({ state: 'off', failed: false, unable: undefined, active: true, kept: false, speed: null }));

/** Both can. Whether it's to be used by itself is `prefs.direct`. */
export const canDirect = (link = useLink.getState(), { unable }: Pick<Direct, 'unable'> = useDirect.getState()): boolean => unable === null && link.phones.some((p) => p.id === link.phone && p.direct);

export function useCanDirect(): boolean {
  const unable = useDirect((direct) => direct.unable);
  return useLink((link) => canDirect(link, { unable }));
}

/** It opens by itself for what's too much for Bluetooth. */
export const helps = (): boolean => way() === 'bluetooth' && canDirect() && usePrefs.getState().direct;

/** Says that something needs it, until what this gives is called. */
export function need(what: string): () => void {
  const { phone } = useLink.getState();
  if (!phone) return () => {};
  const say = (on: boolean) => void host.call('need_direct', { phone, what, on }).catch(() => {});
  say(true);
  return () => say(false);
}

/** You've asked for it, on a page that's open. After a try that didn't work, the Rust side doesn't take the page's word for that. */
export function askFor(what: string): void {
  need('this')();
  need(what);
}

/** For as long as this is on screen, and `on`. */
export function useNeed(what: string, on: boolean): void {
  const phone = useLink((link) => link.phone);
  const here = useLink(connected);
  const can = useCanDirect();
  const active = useDirect((direct) => direct.active);
  const wanted = usePrefs((prefs) => prefs.direct);
  const now = on && here && can && active && wanted;
  useEffect(() => (now ? need(what) : undefined), [now, what, phone]);
}

/** It takes the phone a while to find this computer. The Rust side gives up before this. */
const WITHIN = 200_000;

/** Waits for a connection that's up to files, opening WiFi Direct if that's what it takes. False: there's none to be had, and you've been told. */
export async function needFast(): Promise<boolean> {
  if (fast()) return true;
  if (!connected()) {
    tell('Your phone isn’t connected.');
    return false;
  }
  if (!helps()) {
    tell('That’s too much for Bluetooth. Join the same WiFi on your phone, or plug it in.');
    return false;
  }
  const done = need('this');
  const here = await new Promise<boolean>((resolve) => {
    const end = (well: boolean) => {
      stopLink();
      stopDirect();
      clearTimeout(late);
      resolve(well);
    };
    const stopLink = useLink.subscribe((link) => {
      if (fast(link)) end(true);
      else if (!connected(link)) end(false);
    });
    // Why has been said by then.
    const stopDirect = useDirect.subscribe(({ state }, before) => state === 'off' && before.state !== 'off' && !fast() && end(false));
    const late = setTimeout(() => end(false), WITHIN);
  });
  // It stays for a little while, which is time enough for what needed it to begin.
  done();
  return here;
}

const AWAY_MS = 5 * 60_000;
const isPlaying = () => [...document.querySelectorAll<HTMLMediaElement>('video, audio')].some((one) => !one.paused);

/** Keeps `active` right. */
export function watchYou(isShown: () => boolean): void {
  let last = Date.now();
  const look = () => {
    const active = isPlaying() || (isShown() && Date.now() - last < AWAY_MS);
    if (active !== useDirect.getState().active) useDirect.setState({ active });
  };
  for (const kind of ['pointermove', 'pointerdown', 'keydown', 'wheel']) {
    window.addEventListener(
      kind,
      () => {
        last = Date.now();
        if (!useDirect.getState().active) look();
      },
      { passive: true, capture: true },
    );
  }
  setInterval(look, 15_000);
}
