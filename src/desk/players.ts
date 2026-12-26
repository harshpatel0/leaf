import type { DeskPlayer } from '@/desk/format';
import type { NativeMediaSession } from '@/native/notifications';

/** More than anyone has open. */
const MOST = 8;
const LONGEST = 300;
const STATES: DeskPlayer['state'][] = ['playing', 'paused', 'buffering'];

/** A computer's app has no package, but settings such as "always fetch lyrics" are by app, on the phone and the computer alike. */
const APP = 'desk:';

/** The name of a computer's app, from what stands in for its package. Null: it's one of the phone's. */
export const computerApp = (packageName: string): string | null => (packageName.startsWith(APP) ? packageName.slice(APP.length) : null);

const words = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim().slice(0, LONGEST) : null);
const time = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

/** Players a computer has told of, leaving out what doesn't make sense. */
export function readPlayers(said: unknown): DeskPlayer[] {
  if (!Array.isArray(said)) return [];
  return (said as (Partial<DeskPlayer> | null)[]).slice(0, MOST).flatMap((player) => {
    const [app, title] = [words(player?.app), words(player?.title)];
    if (!player || typeof player.key !== 'string' || !app || !title || !player.state || !STATES.includes(player.state)) return [];
    return {
      key: player.key,
      app,
      title,
      artist: words(player.artist),
      album: words(player.album),
      state: player.state,
      positionMs: time(player.positionMs),
      durationMs: time(player.durationMs) || null,
      speed: time(player.speed) || 1,
      canPrevious: player.canPrevious === true,
      canNext: player.canNext === true,
      canSeek: player.canSeek === true,
      art: words(player.art),
    };
  });
}

/** The same as the Media card has them. `from`: which computer. `at`: when that was where they were up to. */
export function players(list: DeskPlayer[], { from, device, at, cover }: { from: string; device: string; at: number; cover: (art: string) => string | null }): NativeMediaSession[] {
  return list.map(({ key, app, art, ...player }) => ({
    ...player,
    key: `${from}/${key}`,
    packageName: APP + app,
    appLabel: app,
    artUri: art && cover(art),
    capturedAt: at,
    customActions: [],
    computer: true,
    device,
  }));
}
