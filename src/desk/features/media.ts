import type { DeskFeature, Send } from '@/desk/feature';
import type { DeskPlayer } from '@/desk/format';
import { players, readPlayers } from '@/desk/players';
import { useDeskStore } from '@/desk/store';
import { setElsewhere } from '@/data/liveStore';

/** What each computer last said, and its covers, by their ids. */
const from = new Map<string, { players: DeskPlayer[]; at: number; covers: Map<string, string>; send: Send }>();
/** A 300 pixel JPEG is a tenth of this. */
const BIGGEST_COVER = 400_000;

function show(id: string) {
  const { players: list, at, covers, send } = from.get(id)!;
  const device = useDeskStore.getState().computers.find((computer) => computer.id === id)?.name ?? 'Your computer';
  setElsewhere(id, players(list, { from: id, device, at, cover: (art) => covers.get(art) ?? null }), (key, command, to) => send({ t: 'player', key, do: command, to: to ?? undefined }));
}

function forget(id: string) {
  if (from.delete(id)) setElsewhere(id, []);
}

/** What's playing on computers, for the Media card. LeafDesk asks for the phone's own by itself (`media.sessions` in calls.ts). */
export const media: DeskFeature = {
  watch: () => {
    const stop = useDeskStore.subscribe(({ computers }) => {
      for (const id of from.keys()) if (!computers.some((computer) => computer.id === id && computer.connected)) forget(id);
    });
    return () => {
      stop();
      [...from.keys()].forEach(forget);
    };
  },
  hear: {
    media: ({ players: said }, { id, send }) => {
      const list = readPlayers(said);
      const wanted = new Set(list.map((player) => player.art));
      // Only those still in use.
      const covers = new Map([...(from.get(id)?.covers ?? [])].filter(([art]) => wanted.has(art)));
      from.set(id, { players: list, at: Date.now(), covers, send });
      show(id);
    },
    cover: ({ id: art, data }, { id }) => {
      const known = from.get(id);
      if (!known?.players.some((player) => player.art === art)) return;
      if (typeof data !== 'string' || data.length > BIGGEST_COVER || !data.startsWith('data:image/jpeg;base64,')) return;
      known.covers.set(art, data);
      show(id);
    },
  },
};
