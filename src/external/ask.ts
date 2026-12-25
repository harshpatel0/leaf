import { carry } from '@/external/carry';
import type { CardPart } from '@/external/address';
import {
  FormatError,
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
  type AssistantAction,
  type AssistantReply,
  type CardAnswer,
  type CardContext,
  type CardRequest,
  type Description,
  type GlanceAnswer,
  type GlanceRequest,
  type ItemsAnswer,
  type MoreRequest,
  type OptionsAnswer,
  type OptionsRequest,
  type PageRequest,
  type RunRequest,
  type StoredItem,
} from '@/external/format';
import { AskError, hello, region, type LeafRequest, type Route } from '@/external/question';
import { kitFor, useRemoteStore } from '@/external/store';

export { askImage, copyPicture } from '@/external/carry';
export { AskError };

/** Asking a source for its cards. Every question is made here, and every answer is read by format.ts; carry.ts takes them there and back. */

/** Asks a source one thing at one of its addresses (none: its own) and reads the answer. */
async function ask<T>(source: string, route: Route | null, request: LeafRequest, parse: (xml: string, kit?: number) => T): Promise<T> {
  const xml = await carry(source, route, request);
  try {
    return parse(xml, route ? kitFor(source, route[0]) : undefined);
  } catch (e) {
    if (e instanceof NewerKitError && route) useRemoteStore.getState().setKit(source, route[0], e.kit);
    throw new AskError(e instanceof FormatError ? e.message : 'The answer couldn’t be read.');
  }
}

const about = (context: CardContext) => ({ ...hello(), timeZone: region().timeZone, ...context });

/** What LeafDesk asks a card through this phone. */
export type Relayed =
  | { ask: 'render' }
  | { ask: 'page'; page: string }
  /** `page`: the one it was tapped on. */
  | { ask: 'event'; event: NonNullable<CardRequest['event']>; page?: string }
  | ({ ask: 'more' } & Pick<MoreRequest, 'page' | 'list' | 'from'>)
  | ({ ask: 'options' } & Pick<OptionsRequest, 'key' | 'query'>);

/** Which part of a card it's for. */
const partOf = (asked: Relayed): CardPart | undefined => (asked.ask === 'render' ? undefined : asked.ask === 'event' ? (asked.page === undefined ? undefined : 'page') : asked.ask);

/** Passes on a question from LeafDesk. The answer isn't read here: LeafDesk does that, with the same format.ts. */
export const relay = (source: string, kind: string, context: CardContext, asked: Relayed): Promise<string> =>
  carry(source, [kind, partOf(asked)], { ...asked, ...about(context) } as LeafRequest);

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
