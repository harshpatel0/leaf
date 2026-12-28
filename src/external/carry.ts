import { fetch } from 'expo/fetch';

import { recordRequest, snapshotContext } from '@/data/requestLog';
import { LIMITS } from '@/external/format';
import { addressProblem, hostOf, imageUrl, isAppUrl, isPackUrl, routeOf } from '@/external/address';
import { keyFor } from '@/external/keys';
import type { Fetch, Fetched } from '@/external/packFormat';
import { askPack } from '@/external/packs';
import { AskError, checkStatus, hello, type LeafRequest, type Route } from '@/external/question';
import { KEY_HEADER, seal } from '@/external/seal';
import { isTrusted, useRemoteStore, type SourceApp } from '@/external/store';
import { askApp, copyAppPicture, type AppAnswer } from '@/native/appCards';
import { withTimeout } from '@/utils/withTimeout';

/**
 * Carrying a question to a source: a server over the internet, an app on the phone (at the end), or a card pack (packs.ts). Only ask.ts uses this.
 * LeafDesk has its own in its place (desktop/shims/carry.ts).
 *
 * For servers: Expo's own fetch, by name and not the global one: these need its `redirect: 'manual'` (a
 * redirect is never followed, so nothing reaches a server that wasn't added) and an answer read piece by piece (so one that's
 * too big is stopped while it arrives). It isn't seen by the Connection log's wrapper, so each is noted by hand.
 */

const TIMEOUT_MS = 10_000;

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
  /** For a card pack's sites: its own headers, any answer is an answer, and the log says whose request it was. */
  pack?: { headers: Record<string, string>; heard: (status: number) => void };
}

/** One request within the limits. Throws an AskError that says what happened. */
async function guardedFetch({ url, method, body, keyId, accept, maxBytes, tooBig, purpose, polled, pack }: Guarded): Promise<{ bytes: Uint8Array; type: string }> {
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
          headers: pack ? { Accept: accept, ...pack.headers } : { Accept: accept, ...(keyId ? { 'Content-Type': SEALED_TYPE, [KEY_HEADER]: keyId } : body === undefined ? null : { 'Content-Type': 'application/json' }) },
          credentials: 'omit',
          redirect: 'manual',
          signal: hangUp.signal,
        });
        status = response.status;
        // A redirect still isn't followed: the code just hears its number.
        if (pack) pack.heard(response.status);
        else checkStatus(response, url, !!keyId);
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
      description: pack ? 'A card pack’s site, which you allowed, asked for by Leaf.' : 'A remote card you added, asked for by Leaf.',
      tag: { card: pack ? 'pack' : 'remote', service: hostOf(url), purpose, invocation: polled ? 'polled' : 'manual' },
    });
  }
}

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

/** Asks a source one thing at one of its addresses (none: its own). Gives the XML it answers with, unread. */
export async function carry(source: string, route: Route | null, request: LeafRequest): Promise<string> {
  if (isPackUrl(source)) return askPack(source, route, request, fetchForPack);
  if (isAppUrl(source)) return askTrustedApp(source, route?.filter(Boolean).join('/') ?? '', request);
  return new TextDecoder().decode(await askServer(source, route, request, LIMITS.answerBytes, 'The server’s answer is too big for a card.'));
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

/** One thing a pack's code asked for (packFormat.ts has already held it to https and the pack's sites). Never throws. */
async function fetchForPack({ url, method, headers, body }: Fetch, most: number): Promise<Fetched> {
  let status = 0;
  try {
    const { bytes } = await guardedFetch({ url, method, body, accept: '*/*', maxBytes: most, tooBig: 'That answer is too big for a pack.', purpose: 'Card pack', polled: true, pack: { headers, heard: (now) => (status = now) } });
    return { url, status, body: new TextDecoder().decode(bytes) };
  } catch (e) {
    return { url, status: 0, body: '', error: e instanceof Error ? e.message : 'Couldn’t reach it.' };
  }
}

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
