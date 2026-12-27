/** What the phone sends LeafDesk about its cards (src/desk/features/cards.ts), with the app under it replaced. Apart from tools/card-tests, whose stand-ins differ. */
import { expect, mock, test } from 'bun:test';

import type { RootCard } from '@/data/rootStore';
import type { ToDesk } from '@/desk/format';

const root = { cards: [] as RootCard[], disabledWidgets: [] as string[] };
const store = (state: object) => ({ getState: () => state, subscribe: () => () => {} });
mock.module('@/data/rootStore', () => ({ useRootStore: store(root) }));
mock.module('@/data/pinnedStore', () => ({ usePinnedStore: store({ items: [] }) }));
mock.module('@/data/uiStore', () => ({ useUiStore: store({ showPinnedInRoot: true }) }));
mock.module('@/desk/activity', () => ({ deskDid() {} }));
mock.module('@/desk/cards/arrange', () => ({ arrange() {} }));
mock.module('@/desk/cards/edit', () => ({ applyAct() {}, applyEdit() {} }));
mock.module('@/desk/cards/kinds', () => ({ kindOf: () => ({}), watchExtras: () => () => {} }));
mock.module('@/desk/feature', () => ({ LOOK_ONLY: '' }));
// Its summary is different each time, as one with the time in it is.
let looked = 0;
mock.module('@/root/registry', () => ({ cardTitle: () => 'Notes', WIDGETS: { notes: { summary: () => `${looked++}` } } }));

const { cards } = await import('@/desk/features/cards');

type Cards = Extract<ToDesk, { t: 'cards' }>;
const card = (id: string, data: Record<string, unknown>): RootCard => ({ id, type: 'notes', collapsed: false, updatedAt: 1, data }) as RootCard;

/** A computer that has just connected: what it's sent, and how to look for more. */
function join() {
  const sent: Cards[] = [];
  const send = (message: ToDesk) => sent.push(JSON.parse(JSON.stringify(message)) as Cards) > 0;
  const look = cards.join!(send, () => []);
  look();
  return { sent, look, want: (ids: string[]) => cards.hear!.want!({ t: 'want', cards: ids }, { id: 'pc', send, flush: () => {}, may: [] }) };
}

test('a computer hears which cards there are, and gets those it asks for', () => {
  const long = 'x'.repeat(20_000);
  root.cards = [card('a', { text: long }), card('b', { text: long }), card('c', { text: 'short' })];
  const first = join();
  expect(first.sent).toHaveLength(1);
  expect(first.sent[0]).toMatchObject({ order: ['a', 'b', 'c'], changed: [] });
  const marks = first.sent[0].marks!;

  first.want(['a', 'b', 'c', 'gone']);
  // A few at a time, each with the mark it was announced with.
  expect(first.sent.slice(1).map((message) => message.changed.map(({ id }) => id))).toEqual([['a'], ['b', 'c']]);
  for (const one of first.sent.slice(1).flatMap((message) => message.changed)) expect(one.mark).toBe(marks[one.id]);

  // Folding one is the phone's own business, and changing one sends that one.
  root.cards = root.cards.map((one) => (one.id === 'a' ? { ...one, collapsed: true } : one));
  first.look();
  expect(first.sent).toHaveLength(3);
  root.cards = root.cards.map((one) => (one.id === 'b' ? { ...one, data: { text: 'new' }, updatedAt: 2 } : one));
  first.look();
  expect(first.sent[3].changed.map(({ id }) => id)).toEqual(['b']);

  // Back later: only what changed has another mark.
  const again = join().sent[0].marks!;
  expect(Object.keys(marks).filter((id) => marks[id] !== again[id])).toEqual(['b']);
});
