import { fetch } from 'expo/fetch';

import { recordRequest, snapshotContext } from '@/data/requestLog';
import {
  CARDKIT,
  FormatError,
  LIMITS,
  NewerKitError,
  parseActions,
  parseCard,
  parseDescription,
  parseGlance,
  parseMore,
  parseOptions,
  parsePage,
  parseReply,
  parseStored,
  type ActionsRequest,
  type AssistantAction,
  type AssistantReply,
  type CardAnswer,
  type CardContext,
  type CardRequest,
  type Description,
  type DescribeRequest,
  type GlanceAnswer,
  type GlanceRequest,
  type ItemsAnswer,
  type MoreRequest,
  type OptionsAnswer,
  type OptionsRequest,
  type PageRequest,
  type PictureRequest,
  type RunRequest,
  type StoredItem,
  type StoredRequest,
} from '@/external/format';
import { addressProblem, hostOf, isAppUrl, routeOf, type CardPart } from '@/external/address';
import { keyFor } from '@/external/keys';
import { KEY_HEADER, seal } from '@/external/seal';
import { isTrusted, kitFor, useRemoteStore, type SourceApp } from '@/external/store';
import { askApp, copyAppPicture, type AppAnswer } from '@/native/appCards';
import { withTimeout } from '@/utils/withTimeout';

/**
 * Asking a source for its cards: a server over the internet, or an app on the phone (at the end).
 *
 * For servers: Expo's own fetch, by name and not the global one: these need its `redirect: 'manual'` (a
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

function checkStatus(response: { status: number; ok: boolean; headers: { get: (name: string) => string | null } }, url: string, keyed: boolean): void {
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

const SEALED_TYPE = 'application/leaf-sealed';
/** What sealing adds: a nonce and a tag. */
const SEAL_BYTES = 28;

interface Guarded {
  url: string;
  method: 'GET' | 'POST';
  body?: string | Uint8Array<ArrayBuffer>;
  /** Whose access key the body is sealed with. */
  keyId?: string;
  accept: string;
  maxBytes: number;
  tooBig: string;
  purpose: string;
  polled: boolean;
}

/** One request within the limits. Throws an AskError that says what happened. */
async function guardedFetch({ url, method, body, keyId, accept, maxBytes, tooBig, purpose, polled }: Guarded): Promise<{ bytes: Uint8Array; type: string }> {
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
          headers: { Accept: accept, ...(keyId ? { 'Content-Type': SEALED_TYPE, [KEY_HEADER]: keyId } : body === undefined ? null : { 'Content-Type': 'application/json' }) },
          credentials: 'omit',
          redirect: 'manual',
          signal: hangUp.signal,
        });
        status = response.status;
        checkStatus(response, url, !!keyId);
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

type LeafRequest = DescribeRequest | CardRequest | PageRequest | MoreRequest | OptionsRequest | GlanceRequest | ActionsRequest | RunRequest | StoredRequest | PictureRequest;

const PURPOSE: Record<LeafRequest['ask'], string> = {
  describe: 'Card list',
  render: 'Card',
  page: 'Page',
  more: 'More of a list',
  options: 'Setting choices',
  event: 'Tap',
  ataglance: 'At a Glance',
  actions: 'Assistant phrases',
  run: 'Assistant action',
  picture: 'Picture',
  data: 'Stored data',
};

type Route = [kind: string, part?: CardPart];

/** Asks a source one thing at one of its addresses (none: its own) and reads the answer. */
async function ask<T>(source: string, route: Route | null, request: LeafRequest, parse: (xml: string, kit?: number) => T): Promise<T> {
  const xml = isAppUrl(source) ? await askTrustedApp(source, route?.filter(Boolean).join('/') ?? '', request) : new TextDecoder().decode(await askServer(source, route, request, LIMITS.answerBytes, 'The server’s answer is too big for a card.'));
  try {
    return parse(xml, route ? kitFor(source, route[0]) : undefined);
  } catch (e) {
    if (e instanceof NewerKitError && route) useRemoteStore.getState().setKit(source, route[0], e.kit);
    throw new AskError(e instanceof FormatError ? e.message : 'The answer couldn’t be read.');
  }
}

/** With an access key, everything goes and comes back sealed with it: never in the open, not even when the server would take that. */
async function askServer(source: string, route: Route | null, request: LeafRequest, maxBytes: number, tooBig: string): Promise<Uint8Array> {
  const key = await keyFor(source);
  if (key === 'lost') throw new AskError('This server’s access key isn’t on this phone. Put it in again.', 0, true);
  const sealed = key ? await seal(key, route?.filter(Boolean).join('/') ?? '', request) : null;
  const { bytes } = await guardedFetch({
    url: route ? routeOf(source, ...route) : source,
    method: 'POST',
    body: sealed ? new Uint8Array(sealed.body) : JSON.stringify(request),
    keyId: sealed?.keyId,
    accept: sealed ? SEALED_TYPE : 'application/xml, text/xml',
    maxBytes: maxBytes + (sealed ? SEAL_BYTES : 0),
    tooBig,
    purpose: PURPOSE[request.ask],
    polled: request.ask === 'render' || request.ask === 'page' || request.ask === 'ataglance' || request.ask === 'picture',
  });
  if (!sealed) return bytes;
  try {
    return await sealed.open(bytes);
  } catch {
    throw new AskError('The answer wasn’t made with your access key, so Leaf didn’t use it.');
  }
}

const region = () => Intl.DateTimeFormat().resolvedOptions();
const hello = () => ({ version: CARDKIT, locale: region().locale });
const about = (context: CardContext) => ({ ...hello(), timeZone: region().timeZone, ...context });

/** Which cards a server offers. */
export const askDescription = (server: string): Promise<Description> => ask(server, null, { ...hello(), ask: 'describe' }, parseDescription);

/** One card, as it should look now (or after an event). */
export const askCard = (server: string, kind: string, context: CardContext, event?: CardRequest['event']): Promise<CardAnswer> =>
  ask(server, [kind], { ...about(context), ...(event ? { ask: 'event', event } : { ask: 'render' }) }, parseCard);

/** One of a card's pages, as it should look now (or after an event on it). */
export const askPage = (server: string, kind: string, context: CardContext, page: string, event?: PageRequest['event']): Promise<CardAnswer> =>
  ask(server, [kind, 'page'], { ...about(context), page, ...(event ? { ask: 'event', event } : { ask: 'page' }) }, parsePage);

/** What comes next in a list. */
export const askMore = (server: string, kind: string, context: CardContext, where: Pick<MoreRequest, 'page' | 'list' | 'from'>): Promise<ItemsAnswer> =>
  ask(server, [kind, 'more'], { ...about(context), ask: 'more', ...where }, parseMore);

/** What a setting can be. */
export const askOptions = (server: string, kind: string, context: CardContext, key: string, query: string): Promise<OptionsAnswer> =>
  ask(server, [kind, 'options'], { ...about(context), ask: 'options', key, query }, parseOptions);

/** What a card has for At a Glance: its own small answer, so the card isn't asked for just to find out. */
export const askGlance = (server: string, kind: string, context: CardContext, event?: GlanceRequest['event']): Promise<GlanceAnswer> =>
  ask(server, [kind, 'ataglance'], { ...about(context), ...(event ? { ask: 'event', event } : { ask: 'ataglance' }) }, parseGlance);

/** The phrases a card answers to. */
export const askActions = (server: string, kind: string): Promise<AssistantAction[]> => ask(server, [kind, 'assistant'], { ...hello(), ask: 'actions' }, parseActions);

/** One of them was said. */
export const askRun = (server: string, kind: string, context: CardContext, run: Pick<RunRequest, 'id' | 'action' | 'inputs'>): Promise<AssistantReply> =>
  ask(server, [kind, 'assistant'], { ...about(context), ask: 'run', ...run }, parseReply);

/** What a card keeps where it comes from, once everything in `clear` has been erased there. */
export const askStored = (server: string, kind: string, clear: string[] = []): Promise<StoredItem[]> => ask(server, [kind, 'data'], { ...hello(), ask: 'data', clear }, parseStored);

const IMAGE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

/** A picture from the card's own server. Throws for any other server. */
export async function askImage(server: string, src: string): Promise<{ bytes: Uint8Array; extension: string }> {
  const url = imageUrl(server, src);
  if (!url) throw new AskError('Pictures have to come from the card’s own server.');
  if (await keyFor(server)) {
    const { pathname, search } = new URL(url);
    const sealed = await askServer(server, null, { ...hello(), ask: 'picture', src: pathname + search }, LIMITS.imageBytes, 'That picture is too big.');
    const kind = kindOfPicture(sealed);
    if (!kind) throw new AskError('That isn’t a kind of picture Leaf shows.');
    return { bytes: sealed, extension: kind };
  }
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

/** From its first bytes: a sealed picture comes without a type. */
function kindOfPicture(bytes: Uint8Array): string | null {
  const start = String.fromCharCode(...bytes.slice(0, 12));
  if (start.startsWith('\x89PNG')) return 'png';
  if (start.startsWith('\xff\xd8\xff')) return 'jpg';
  if (start.startsWith('GIF8')) return 'gif';
  return start.startsWith('RIFF') && start.endsWith('WEBP') ? 'webp' : null;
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

// ------------------------------------------------------------------ apps

const APP_TIMEOUT_MS = 5_000;

const APP_PROBLEM: Record<Exclude<AppAnswer['state'], 'ok'>, (app: string) => string> = {
  missing: (app) => `${app} isn’t installed any more, or has stopped offering cards.`,
  changed: (app) => `${app} isn’t from who made it when you trusted it, so it’s been switched off. Look at it in Settings → Cards & data → App cards.`,
  refused: (app) => `${app} wouldn’t let Leaf in.`,
  busy: (app) => `${app} still hasn’t answered. Try again in a moment.`,
  big: (app) => `${app}’s answer is too big for a card.`,
  failed: (app) => `${app} didn’t answer.`,
};

/** The app behind a source, only while it's trusted: every question to an app comes through here. */
function trustedApp(source: string): { id: string; app: SourceApp } {
  const server = useRemoteStore.getState().servers.find((s) => s.url === source);
  if (!server?.app || !isTrusted(server.app)) throw new AskError('That app is switched off in Settings → Cards & data → App cards.');
  return { id: server.id, app: server.app };
}

/** An app that hangs can't be hung up on, only no longer waited for. */
function inTime<T>(answer: Promise<T>, late: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new AskError(late)), APP_TIMEOUT_MS);
  });
  return Promise.race([answer, tooLate]).finally(() => clearTimeout(timer));
}

async function askTrustedApp(source: string, path: string, request: LeafRequest): Promise<string> {
  const { id, app } = trustedApp(source);
  const { state, xml } = await inTime(askApp(app, path, JSON.stringify(request), LIMITS.answerBytes), `${app.label} took too long to answer.`);
  if (state === 'ok' && xml !== null) return xml;
  const problem = state === 'ok' ? 'failed' : state;
  // Someone else's app under the same name: off until it's trusted again.
  if (problem === 'changed') useRemoteStore.getState().setApp(id, { trustedOn: null });
  throw new AskError(APP_PROBLEM[problem](app.label));
}

/** Copies one of an app's own pictures to `file`. */
export async function copyPicture(source: string, src: string, file: string): Promise<boolean> {
  const { app } = trustedApp(source);
  return inTime(copyAppPicture(app, src, file, LIMITS.imageBytes), `${app.label} took too long to answer.`);
}
