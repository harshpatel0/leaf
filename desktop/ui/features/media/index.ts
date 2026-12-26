import { create } from 'zustand';

import { setElsewhere } from '@/data/liveStore';
import type { DeskPlayer } from '@/desk/format';
import { players as sessions } from '@/desk/players';

import type { WindowFeature } from '../../link/feature';
import { host, leads } from '../../link/host';
import { connected, fast, send, useLink } from '../../link/link';
import { usePrefs } from '../../link/prefs';
import { share } from '../../link/shared';

import { MediaChoice } from './MediaChoice';

/** What's playing on this computer, and when that was where it was up to. */
const useHere = create<{ players: DeskPlayer[]; at: number }>()(() => ({ players: [], at: 0 }));

share('media', useHere);

const press = (key: string, command: string, to: number | null) => {
  void host.call('media_do', { key, command, to }).catch(() => {});
  return true;
};

/** In this window's Media card, beside what the phone has. */
useHere.subscribe(({ players, at }) =>
  setElsewhere('here', sessions(players, { from: 'here', device: 'This computer', at, cover: (art) => art }), (key, command, to) => press(key, command, to)),
);

/** Each cover's id for the phone, and whether it has it. */
const covers = new Map<string, { id: string; sent: boolean }>();
let last = 0;

/** Tells the phone all of it. */
function tell() {
  if (!connected()) return;
  const { players, at } = useHere.getState();
  for (const art of covers.keys()) if (!players.some((player) => player.art === art)) covers.delete(art);
  const since = Date.now() - at;
  void send({
    t: 'media',
    players: players.map((player) => {
      const { art, state, speed, positionMs } = player;
      if (art && !covers.has(art)) covers.set(art, { id: String(++last), sent: false });
      return { ...player, positionMs: Math.round(state === 'playing' ? positionMs + since * speed : positionMs), art: art && covers.get(art)!.id };
    }),
  });
  tellCovers();
}

/** Bluetooth would be busy with one for seconds. */
function tellCovers() {
  if (!fast()) return;
  for (const [data, cover] of covers) {
    if (cover.sent) continue;
    cover.sent = true;
    void send({ t: 'cover', id: cover.id, data });
  }
}

function watch(on: boolean) {
  void host.call('watch_media', { on }).catch(() => {});
  if (!on) useHere.setState({ players: [], at: Date.now() });
}

export function switchMedia(on: boolean): void {
  usePrefs.setState({ media: on });
  if (connected()) watch(on);
}

const sharing: Partial<WindowFeature> = {
  start: () => {
    useHere.subscribe(tell);
    useLink.subscribe((now, before) => fast(now) !== fast(before) && tellCovers());
  },
  event: { media: ({ players }) => useHere.setState({ players, at: Date.now() }) },
  hear: { player: ({ key, do: command, to }) => void (usePrefs.getState().media && press(key, command, to ?? null)) },
  allowed: () => {
    // A phone that has only just connected has none of it.
    covers.clear();
    if (usePrefs.getState().media) watch(true);
  },
  gone: () => watch(false),
};

/** What's playing on this computer, in the Media card here and on the phone. What the phone plays comes the way any card's data does. */
export const media: WindowFeature = {
  name: 'media',
  Settings: MediaChoice,
  ...(leads ? sharing : {}),
};
