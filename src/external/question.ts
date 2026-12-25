import type { CardPart } from '@/external/address';
import {
  CARDKIT,
  LIMITS,
  type ActionsRequest,
  type CardRequest,
  type DescribeRequest,
  type GlanceRequest,
  type MoreRequest,
  type OptionsRequest,
  type PageRequest,
  type PictureRequest,
  type RunRequest,
  type StoredRequest,
} from '@/external/format';

/** What's the same however a question is carried (carry.ts, and LeafDesk's own): what's in it, and what can go wrong. */

export type LeafRequest = DescribeRequest | CardRequest | PageRequest | MoreRequest | OptionsRequest | GlanceRequest | ActionsRequest | RunRequest | StoredRequest | PictureRequest;

/** One of a source's cards, and what about it. */
export type Route = [kind: string, part?: CardPart];

export const region = () => Intl.DateTimeFormat().resolvedOptions();
export const hello = () => ({ version: CARDKIT, locale: region().locale });

/** Why a server gave no card, in words for the person looking at it. */
export class AskError extends Error {
  constructor(
    message: string,
    /** It asked to be left alone this long. */
    readonly waitMs = 0,
    /** An access key would help: there's none, or not the right one. */
    readonly needsKey = false,
  ) {
    super(message);
  }
}

/** "120", or a date: how long a busy server wants to be left alone. */
function retryAfterMs(header: string | null): number {
  if (!header) return 0;
  const seconds = Number(header);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(ms) ? Math.min(LIMITS.longestRefresh * 1000, Math.max(0, ms)) : 0;
}

/** Throws for any answer but a good one. A redirect is never followed. */
export function checkStatus(response: { status: number; ok: boolean; headers: { get: (name: string) => string | null } }, url: string, keyed: boolean): void {
  const { status } = response;
  if (response.ok) return;
  if (status >= 300 && status < 400) {
    let to: string | null = null;
    try {
      to = new URL(response.headers.get('location') ?? '', url).href;
    } catch {
      // It didn't say where.
    }
    throw new AskError(to ? `The server has moved to ${to}. Add that address if you trust it.` : 'The server sent Leaf somewhere else.');
  }
  if (status === 401) throw new AskError(keyed ? 'The server doesn’t take this access key.' : 'This needs an access key from whoever runs the server.', 0, true);
  if (status === 403) throw new AskError(keyed ? 'Your access key isn’t for this card.' : 'The server won’t let Leaf in.', 0, keyed);
  if (status === 409 && keyed) throw new AskError('The server turned that down as too old. Check that the phone and the server both have the right time.');
  if (status === 404) throw new AskError('There’s nothing at that address any more.');
  if (status === 429 || status === 503) throw new AskError('The server is busy.', retryAfterMs(response.headers.get('retry-after')));
  throw new AskError(`The server answered with an error (${status}).`);
}
