import { addressProblem, imageUrl, routeOf } from '@/external/address';
import type { Relayed } from '@/external/ask';
import { LIMITS } from '@/external/format';
import { AskError, checkStatus, type LeafRequest, type Route } from '@/external/question';
import { remoteData, useRemoteStore } from '@/external/store';
import { useRootStore } from '@/data/rootStore';

import { isDirect } from '../ui/features/cards/direct';
import { host, type ServerAnswer } from '../ui/link/host';
import { ask, connected, may, Refusal } from '../ui/link/link';

/**
 * How a computer carries a question to a card's source, in place of src/external/carry.ts. A server is asked straight from here.
 * One that can't be reached, needs an access key, or is an app is asked through the phone.
 */

/** A server that couldn't be reached from here isn't tried again for this long: each try could take 10 seconds. */
const AVOID_MS = 10 * 60_000;
const avoided = new Map<string, number>();
// On another network it may be there after all.
window.addEventListener('online', () => avoided.clear());

/** The server never answered, so the phone may do better. Any other failure would be the same from there. */
class Unreached extends AskError {}

async function straight(url: string, accept: string, body: string | undefined, most: number, tooBig: string): Promise<ServerAnswer & { body: string }> {
  const problem = addressProblem(new URL(url), useRemoteStore.getState().allowHttp);
  if (problem) throw new AskError(problem);
  const answer = await host.call('ask_server', { url, accept, body, most }).catch((e: unknown) => {
    throw new Unreached(String(e));
  });
  const headers: Record<string, string | null> = { location: answer.location, 'retry-after': answer.retryAfter };
  checkStatus({ status: answer.status, ok: answer.status >= 200 && answer.status < 300, headers: { get: (name) => headers[name] ?? null } }, url, false);
  if (answer.body === null) throw new AskError(tooBig);
  return { ...answer, body: answer.body };
}

/** From here if that works, and otherwise through the phone. */
async function eitherWay<T>(source: string, here: () => Promise<T>, phone: () => Promise<T>): Promise<T> {
  if (isDirect(source) && (!connected() || Date.now() > (avoided.get(source) ?? 0))) {
    try {
      const answer = await here();
      avoided.delete(source);
      return answer;
    } catch (e) {
      if (!(e instanceof Unreached) || !connected()) throw e;
      avoided.set(source, Date.now() + AVOID_MS);
    }
  }
  try {
    return await phone();
  } catch (e) {
    const { message, waitMs } = e instanceof Refusal ? e : new Refusal('Your phone couldn’t do that');
    throw new AskError(message.endsWith('.') ? message : `${message}.`, waitMs);
  }
}

/** A question without what the phone fills in itself. */
function forPhone(request: LeafRequest): Relayed | null {
  switch (request.ask) {
    case 'render':
      return { ask: 'render' };
    case 'page':
      return { ask: 'page', page: request.page };
    case 'more':
      return { ask: 'more', page: request.page, list: request.list, from: request.from };
    case 'options':
      return { ask: 'options', key: request.key, query: request.query };
    case 'event':
      return request.event ? { ask: 'event', event: request.event, ...('page' in request ? { page: request.page } : null) } : null;
    default:
      return null;
  }
}

/** The card on Root that a source knows by `ref`. */
const cardBy = (ref: string) => useRootStore.getState().cards.find((card) => (remoteData(card).ref ?? card.id) === ref)?.id;

export async function carry(source: string, route: Route | null, request: LeafRequest): Promise<string> {
  const asked = forPhone(request);
  const card = 'card' in request ? cardBy(request.card) : undefined;
  // What a source offers, its phrases and what it keeps are the phone's to ask.
  if (!route || !asked || !card || !('card' in request)) throw new AskError('That’s only on your phone.');
  if (asked.ask === 'event') {
    if (!may('edit')) throw new AskError('This computer can only look. You can change that on your phone, in Leaf’s settings under LeafDesk.');
    // Its settings and state are the phone's, so it has to hear how a tap went.
    if (!connected()) throw new AskError('Your phone isn’t connected.');
  }
  const { settings, state } = request;
  return eitherWay(
    source,
    async () => (await straight(routeOf(source, ...route), 'application/xml, text/xml', JSON.stringify(request), LIMITS.answerBytes, 'The server’s answer is too big for a card.')).body,
    // A tap keeps its id, so if the server did hear it the first time, it isn't done twice.
    () => ask('card', { card, question: { ...asked, settings, state } }),
  );
}

/** A picture from a card's source, in base64. */
export async function carryPicture(source: string, src: string): Promise<string> {
  const server = useRemoteStore.getState().servers.find((s) => s.url === source);
  const card = useRootStore.getState().cards.find((c) => server && remoteData(c).server === server.id)?.id;
  const url = isDirect(source) ? imageUrl(source, src) : null;
  if (!card || (isDirect(source) && !url)) throw new AskError('Pictures have to come from the card’s own server.');
  return eitherWay(
    source,
    async () => (await straight(url ?? '', 'image/png, image/jpeg, image/webp, image/gif', undefined, LIMITS.imageBytes, 'That picture is too big.')).body,
    () => ask('cardPicture', { card, src }),
  );
}
