import { fetch } from 'expo/fetch';

import { recordRequest, snapshotContext } from '@/data/requestLog';
import { FORMAT_VERSION, FormatError, LIMITS, parseCard, parseDescription, type CardAnswer, type CardRequest, type Description, type DescribeRequest } from '@/external/format';
import { addressProblem, hostOf } from '@/external/address';
import { useRemoteStore } from '@/external/store';
import { withTimeout } from '@/utils/withTimeout';

/**
 * Asking a server for its cards. Expo's own fetch, by name and not the global one: these need its `redirect: 'manual'` (a
 * redirect is never followed, so nothing reaches a server that wasn't added) and an answer read piece by piece (so one that's
 * too big is stopped while it arrives). It isn't seen by the Connection log's wrapper, so each is noted by hand.
 */

const TIMEOUT_MS = 10_000;

/** Why a server gave no card, in words for the person looking at it. */
export class AskError extends Error {
  constructor(
    message: string,
    /** It asked to be left alone this long. */
    readonly waitMs = 0,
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

function checkStatus(response: { status: number; ok: boolean; headers: { get: (name: string) => string | null } }, url: string): void {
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
  if (status === 401 || status === 403) throw new AskError('The server wants an access key, which Leaf can’t send yet.');
  if (status === 429 || status === 503) throw new AskError('The server is busy.', retryAfterMs(response.headers.get('retry-after')));
  throw new AskError(`The server answered with an error (${status}).`);
}

/** The whole answer, given up on as soon as it's over `max` bytes. */
async function readBytes(response: Awaited<ReturnType<typeof fetch>>, max: number, tooBig: string): Promise<Uint8Array> {
  if (Number(response.headers.get('content-length') ?? 0) > max) throw new AskError(tooBig);
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const pieces: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) throw new AskError(tooBig);
    pieces.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const piece of pieces) {
    all.set(piece, at);
    at += piece.length;
  }
  return all;
}

interface Guarded {
  url: string;
  method: 'GET' | 'POST';
  body?: string;
  accept: string;
  maxBytes: number;
  tooBig: string;
  purpose: string;
  polled: boolean;
}

/** One request within the limits. Throws an AskError that says what happened. */
async function guardedFetch({ url, method, body, accept, maxBytes, tooBig, purpose, polled }: Guarded): Promise<{ bytes: Uint8Array; type: string }> {
  // The build allows http to anywhere, so this is what holds it to your own network, and to being switched on.
  const problem = addressProblem(new URL(url), useRemoteStore.getState().allowHttp);
  if (problem) throw new AskError(problem);
  const startedAt = Date.now();
  const context = snapshotContext();
  let status: number | null = null;
  let error: string | null = null;
  try {
    return await withTimeout(TIMEOUT_MS, async (signal) => {
      // Its own controller, so an answer that's too big is hung up on, not just ignored.
      const hangUp = new AbortController();
      const stop = () => hangUp.abort();
      signal.addEventListener('abort', stop);
      try {
        const response = await fetch(url, {
          method,
          body,
          headers: { Accept: accept, ...(body === undefined ? null : { 'Content-Type': 'application/json' }) },
          credentials: 'omit',
          redirect: 'manual',
          signal: hangUp.signal,
        });
        status = response.status;
        checkStatus(response, url);
        return { bytes: await readBytes(response, maxBytes, tooBig), type: response.headers.get('content-type') ?? '' };
      } catch (e) {
        hangUp.abort();
        if (signal.aborted) throw new AskError('The server took too long to answer.');
        throw e;
      } finally {
        signal.removeEventListener('abort', stop);
      }
    });
  } catch (e) {
    const known = e instanceof AskError ? e : new AskError('Couldn’t reach the server.');
    error = known.message;
    throw known;
  } finally {
    recordRequest({
      url,
      method,
      startedAt,
      durationMs: Date.now() - startedAt,
      status,
      error,
      context,
      description: 'A remote card you added, asked for by Leaf.',
      tag: { card: 'remote', service: hostOf(url), purpose, invocation: polled ? 'polled' : 'manual' },
    });
  }
}

async function ask<T>(url: string, request: DescribeRequest | CardRequest, parse: (raw: unknown) => T): Promise<T> {
  const { bytes } = await guardedFetch({
    url,
    method: 'POST',
    body: JSON.stringify(request),
    accept: 'application/json',
    maxBytes: LIMITS.answerBytes,
    tooBig: 'The server’s answer is too big for a card.',
    purpose: request.ask === 'describe' ? 'Card list' : request.ask === 'event' ? 'Card tap' : 'Card',
    polled: request.ask === 'render',
  });
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new AskError('The server answered, but not with a Leaf card.');
  }
  try {
    return parse(raw);
  } catch (e) {
    throw new AskError(e instanceof FormatError ? e.message : 'The server’s answer couldn’t be read.');
  }
}

const region = () => Intl.DateTimeFormat().resolvedOptions();

/** Which cards a server offers. */
export const askDescription = (url: string): Promise<Description> =>
  ask(url, { version: FORMAT_VERSION, ask: 'describe', locale: region().locale }, parseDescription);

/** One card, as it should look now (or after an event). */
export function askCard(url: string, request: Omit<CardRequest, 'version' | 'locale' | 'timeZone'>): Promise<CardAnswer> {
  const { locale, timeZone } = region();
  return ask(url, { version: FORMAT_VERSION, locale, timeZone, ...request }, parseCard);
}

const IMAGE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

/** A picture from the card's own server. Throws for any other server. */
export async function askImage(server: string, src: string): Promise<{ bytes: Uint8Array; extension: string }> {
  const url = imageUrl(server, src);
  if (!url) throw new AskError('Pictures have to come from the card’s own server.');
  const { bytes, type } = await guardedFetch({
    url,
    method: 'GET',
    accept: Object.keys(IMAGE_TYPES).join(', '),
    maxBytes: LIMITS.imageBytes,
    tooBig: 'That picture is too big.',
    purpose: 'Picture',
    polled: true,
  });
  const extension = IMAGE_TYPES[type.split(';')[0].trim().toLowerCase()];
  if (!extension) throw new AskError('That isn’t a kind of picture Leaf shows.');
  return { bytes, extension };
}

/** Where a picture is, or null when it isn't on the card's own server. `src` may be just a path. */
export function imageUrl(server: string, src: string): string | null {
  try {
    const home = new URL(server);
    const url = new URL(src, home);
    return url.protocol === home.protocol && url.host === home.host && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
