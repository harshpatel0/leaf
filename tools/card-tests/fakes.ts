/**
 * Leaf's own half (src/external/answers.ts, places.ts, store.ts), with the parts of the app under it replaced: storage is a map,
 * and what a source answers is up to each test. `reset()` before each.
 */
import { mock } from 'bun:test';

import { parseCard, parseDescription, parseMore, parsePage, type CardInfo } from '../../src/external/format';

export const CARD = 'card-1';
export const saved = new Map<string, any>();
export const toasts: string[] = [];
/** What was asked for: "card", "card!tap", "page story/1", "more 2". */
export const asked: string[] = [];
let reply: (what: string) => string | null | Promise<string | null> = () => null;
/** What the source says to each question from now on. Null: it can't be reached. */
export const answerWith = (next: typeof reply): void => void (reply = next);

export const root = {
  cards: [] as any[],
  updateCardData(id: string, changes: object) {
    root.cards = root.cards.map((card) => (card.id === id ? { ...card, data: { ...card.data, ...changes } } : card));
  },
  setWidgetEnabled() {},
};

class AskError extends Error {
  waitMs = 0;
  needsKey = false;
}
async function ask<T>(what: string, parse: (xml: string) => T): Promise<T> {
  asked.push(what);
  const xml = await reply(what);
  if (xml === null) throw new AskError('Couldn’t reach the server.');
  return parse(xml);
}
const tap = (event?: { action: string }) => (event ? `!${event.action}` : '');

const storage = { getItem: (name: string) => saved.get(name) ?? null, setItem: (name: string, value: any) => void saved.set(name, value), removeItem: (name: string) => void saved.delete(name) };
// The store itself isn't saved here; only answers are.
mock.module('@/data/storage', () => ({ mmkvStorage: storage, persistStorage: () => ({ getItem: () => null, setItem() {}, removeItem() {} }) }));
mock.module('@/data/rootStore', () => ({ useRootStore: { getState: () => root } }));
mock.module('@/ui/toast', () => ({ toast: (text: string) => toasts.push(text) }));
mock.module('@/native/cardPacks', () => ({ canRunPackCode: () => false, runPackScript: async () => '', unzipPack: async () => [] }));
mock.module('@/external/keys', () => ({ saveKey() {}, tryKey() {} }));
/** Pictures that can't be had right now. */
export const missing = new Set<string>();
mock.module('expo-file-system', () => {
  class Fake {
    uri: string;
    exists = false;
    constructor(_in: unknown, name: string) {
      this.uri = `file:///${name}`;
    }
    create() {}
    write() {}
  }
  return { Directory: Fake, File: Fake, Paths: { cache: '' } };
});
mock.module('@/external/ask', () => ({
  AskError,
  copyPicture: async () => false,
  askImage: async (_server: string, src: string) => {
    asked.push(`picture ${src}`);
    if (missing.has(src)) throw new AskError('Couldn’t reach the server.');
    return { bytes: new Uint8Array(1), extension: 'png' };
  },
  askActions: async () => [],
  askDescription: async () => null,
  askCard: (_source: string, _kind: string, _context: object, event?: any) => ask(`card${tap(event)}`, parseCard),
  askPage: (_source: string, _kind: string, _context: object, page: string, event?: any) => ask(`page ${page}${tap(event)}`, parsePage),
  askMore: (_source: string, _kind: string, _context: object, { from }: { from: string }) => ask(`more ${from}`, parseMore),
}));

export const answers = await import('../../src/external/answers');
export const places = await import('../../src/external/places');
export const store = await import('../../src/external/store');
export const images = await import('../../src/external/images');

export const describeCard = (settings = '', kit = 3): CardInfo => parseDescription(`<cards version="${kit}"><card kind="k" title="T">${settings}</card></cards>`).cards[0];

/** One card on Root, from a server that offers `info`. */
export function reset(info: CardInfo = describeCard(), settings: object = {}): void {
  answers.forgetAnswers(CARD);
  for (const kept of [saved, toasts, asked] as { clear?: () => void; length?: number }[]) if (kept.clear) kept.clear();
  toasts.length = asked.length = 0;
  root.cards = [{ id: CARD, type: 'remote', data: { server: 's', kind: 'k', ref: 'r', settings } }];
  store.useRemoteStore.setState({ enabled: true, allowHttp: true, servers: [{ id: 's', url: 'http://x/', name: null, cards: [info], on: ['k'], titles: {}, actions: {}, describedAt: Date.now() }] });
  answerWith(() => null);
}
