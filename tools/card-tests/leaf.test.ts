/** What Leaf does with answers: when it asks, taps, pages, lists that go on, and settings a tap changes. */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { parseCard } from '../../src/external/format';
import { answers, answerWith, asked, CARD, describeCard, images, missing, places, reset, root, saved, store, toasts } from './fakes';

const { answerFor, askFor, contextOf, loadMore, longerList, newEvent, nextAskAt, pageKey } = answers;
const card = (inside: string, attributes = '') => `<card version="3" ${attributes}>${inside}</card>`;
const onPage = (page: string) => answerFor(pageKey(CARD, page));
const trail = () => places.placeOf(CARD).trail;
const tap = (action = 'go', page: string | null = null) => askFor(CARD, page, newEvent(action, null, {}));
/** Lists are loaded again on their own time. */
const settle = () => Bun.sleep(5);

beforeEach(() => reset());

describe('when a card is asked for', () => {
  const NOW = 10_000_000;
  const answer = (attributes = '') => ({ answer: parseCard(card('<text>x</text>', attributes)), at: NOW - 30_000, asked: '{}', done: 0 });
  const failed = (count: number, ago: number, waitMs = 0) => ({ at: 0, asked: '', done: 0, failure: { text: '', at: NOW - ago, count, asked: '{}', waitMs } });

  test('at once when there’s no answer, or its settings changed', () => {
    expect(nextAskAt({ at: 0, asked: '', done: 0 }, '{}', NOW, false)).toBe(NOW);
    expect(nextAskAt(answer(), '{"a":1}', NOW, false)).toBe(NOW);
  });

  test('when the answer said, and otherwise once it’s shown again after a minute', () => {
    expect(nextAskAt(answer('refreshAfter="600"'), '{}', NOW, false)).toBe(NOW - 30_000 + 600_000);
    expect(nextAskAt(answer(), '{}', NOW, false)).toBeNull();
    expect(nextAskAt({ ...answer(), at: NOW - 61_000 }, '{}', NOW, false)).toBe(NOW);
    expect(nextAskAt({ ...answer(), outdated: true }, '{}', NOW, false)).toBe(NOW - 30_000 + answers.SHORTEST_NEWS_MS);
  });

  test('not while a tap is on its way', () => {
    expect(nextAskAt({ ...answer(), sending: newEvent('a', null, {}) }, '{}', NOW, true)).toBeNull();
  });

  test('longer and longer after failures, up to an hour, or as long as the server asks', () => {
    expect([1, 2, 3, 20].map((count) => (nextAskAt(failed(count, 0), '{}', NOW, false)! - NOW) / 60_000)).toEqual([1, 2, 4, 60]);
    expect(nextAskAt(failed(20, 0), '{}', NOW, true)).toBe(NOW + 60_000);
    expect(nextAskAt(failed(1, 0, 300_000), '{}', NOW, true)).toBe(NOW + 300_000);
    expect(nextAskAt(failed(5, 0), '{"changed":1}', NOW, false)).toBe(NOW);
  });
});

describe('where you are', () => {
  test('pages open and close, and full screen goes back to where it was opened from', () => {
    places.openPage(CARD, 'a', true);
    expect(places.placeOf(CARD)).toEqual({ trail: ['a'], from: 0, wantsFull: true });
    places.tookFull(CARD);
    places.openPage(CARD, 'b', false);
    places.openPage(CARD, 'b', false);
    expect(trail()).toEqual(['a', 'b']);
    places.closedFull(CARD);
    expect(trail()).toEqual([]);
    expect(places.goBack(CARD)).toBe(false);
    places.openPage(CARD, null, true);
    expect(places.placeOf(CARD)).toEqual({ trail: [], from: null, wantsFull: true });
  });

  test('the trail has an end', () => {
    for (let i = 0; i < 50; i++) places.openPage(CARD, `p${i}`, false);
    expect(trail()).toHaveLength(20);
    expect(trail().at(-1)).toBe('p49');
  });
});

describe('answers', () => {
  const source = (what: string): string | null =>
    what === 'card'
      ? card('<state>s1</state><page name="story/1" title="One"><text>1</text></page>')
      : what === 'page story/1!delete'
        ? '<page version="3" go="back" message="Gone"/>'
        : what.startsWith('page')
          ? '<page version="3" title="Two"><state>s2</state><text>2</text></page>'
          : null;
  beforeEach(() => answerWith(source));

  test('pages sent along are there at once, and a page can change the card’s state', async () => {
    await askFor(CARD);
    expect(onPage('story/1').answer!.title).toBe('One');
    expect(nextAskAt(onPage('story/1'), '{}', Date.now(), false)).toBeNull();
    await askFor(CARD, 'story/2');
    expect(onPage('story/2').answer!.title).toBe('Two');
    expect(answerFor(CARD).answer!.state).toBe('s2');
    // Only the card is saved.
    expect(saved.size).toBe(1);
  });

  test('a tap can go back, and the other pages are due again', async () => {
    await askFor(CARD);
    await askFor(CARD, 'story/2');
    places.openPage(CARD, 'story/1', false);
    await tap('delete', 'story/1');
    expect(trail()).toEqual([]);
    expect(toasts).toEqual(['Gone']);
    expect(onPage('story/1').answer).toBeUndefined();
    expect(answerFor(CARD).outdated).toBe(true);
    expect(onPage('story/2').outdated).toBe(true);
  });

  test('you’re left where you are if you’ve moved on since the tap', async () => {
    places.openPage(CARD, 'story/2', false);
    await tap('delete', 'story/1');
    expect(trail()).toEqual(['story/2']);
  });

  test('a tap that didn’t get through is kept, to try again', async () => {
    await askFor(CARD);
    answerWith(() => null);
    await tap('x', 'story/2');
    expect(onPage('story/2').unsent!.action).toBe('x');
    expect(answerFor(CARD).failure).toBeUndefined();
    await askFor(CARD);
    // The last good card stays.
    expect(answerFor(CARD)).toMatchObject({ failure: { count: 1 }, answer: { state: 's1' } });
  });

  test('a second tap waits for the first', async () => {
    await Promise.all([tap('one'), tap('two')]);
    expect(asked).toEqual(['card!one']);
  });

  test('a restart keeps the card and the pages that came with it', () => {
    saved.set('remote.answer.other', JSON.stringify({ answer: parseCard(card('<page name="p" title="P"><text>1</text></page>')), at: 5, asked: '{}', shape: 3 }));
    expect(answerFor(pageKey('other', 'p')).answer!.title).toBe('P');
  });

  test('nothing is left of a card that’s deleted', async () => {
    await askFor(CARD);
    answers.forgetAnswers(CARD);
    expect(saved.size).toBe(0);
    expect(onPage('story/1').answer).toBeUndefined();
  });
});

describe('lists that go on', () => {
  let round = 0;
  const source =
    (first = '2') =>
    (what: string): string | null => {
      if (what.startsWith('card')) return card(`<collapsed><list id="f"><item>a</item></list></collapsed><expanded><list id="f" more="${first}"><item>a</item></list></expanded>`);
      const items: Record<string, string> = { 'more 2': `<more version="3" next="3"><item>b${round}</item></more>`, 'more 3': `<more version="3"><item>c${round}</item></more>`, 'more 9': '<more version="3" next="3"><item>z</item></more>' };
      return items[what] ?? null;
    };
  const list = () => longerList(CARD, null, 'f');
  const titles = () => list()?.items.map((item) => item.title);

  beforeEach(async () => {
    round = 0;
    answerWith(source());
    await askFor(CARD);
    // Once more than there is.
    for (let i = 0; i < 3; i++) await loadMore(CARD, null, 'f', '2');
  });

  test('load a piece at a time, to the end', () => {
    expect(titles()).toEqual(['b0', 'c0']);
    expect(list()!.next).toBeNull();
    expect(asked).toEqual(['card', 'more 2', 'more 3']);
  });

  test('are left alone by a refresh that changed nothing', async () => {
    asked.length = 0;
    await askFor(CARD);
    await settle();
    expect(asked).toEqual(['card']);
    expect(titles()).toEqual(['b0', 'c0']);
  });

  test('are loaded again after a tap, or when they end somewhere else', async () => {
    round = 1;
    await tap();
    await settle();
    expect(titles()).toEqual(['b1', 'c1']);
    answerWith(source('9'));
    await askFor(CARD);
    await settle();
    expect(titles()).toEqual(['z', 'c1']);
    expect(list()!.first).toBe('9');
  });

  test('go when the card has no such list any more', async () => {
    answerWith(() => card('<text>x</text>'));
    await askFor(CARD);
    await settle();
    expect(list()).toBeUndefined();
  });
});

describe('settings a tap changes', () => {
  const INFO = () => describeCard('<setting key="league" type="choice" label="L"><option value="afl">AFL</option><option value="nrl">NRL</option></setting><setting key="teams" type="list" label="T" search="true"/><setting key="note" type="text" label="N"/>');
  const change = (league: string) => card(`<setting key="league" value="${league}"/><setting key="teams"><option value="8">Eagles</option></setting><setting key="other" value="x"/><text>x</text>`);
  const data = () => root.cards[0].data;
  const due = () => nextAskAt(answerFor(CARD), JSON.stringify(contextOf(root.cards[0], store.sourceOf(root.cards[0]).info!).settings), Date.now(), false);
  beforeEach(() => reset(INFO(), { note: 'mine' }));

  test('are saved, only the card’s own, with nothing asked again', async () => {
    answerWith(() => change('nrl'));
    await tap();
    expect(data().settings).toEqual({ note: 'mine', league: 'nrl', teams: ['8'] });
    expect(data().labels.teams).toEqual({ '8': 'Eagles' });
    expect(due()).toBeNull();
  });

  test('can come from a page', async () => {
    answerWith(() => '<page version="3"><setting key="league" value="nrl"/><text>x</text></page>');
    await tap('go', 'p');
    expect(data().settings.league).toBe('nrl');
  });

  test('aren’t saved without a tap, nor as something they can’t be', async () => {
    answerWith(() => change('nrl'));
    await askFor(CARD);
    expect(data().settings).toEqual({ note: 'mine' });
    await tap();
    answerWith(() => card('<setting key="league" value="zzz"/><text>x</text>'));
    await tap();
    expect(data().settings.league).toBe('nrl');
  });

  test('don’t undo one you change meanwhile, and then the card is asked again', async () => {
    answerWith(() => {
      root.updateCardData(CARD, { settings: { ...data().settings, note: 'newer' } });
      return change('nrl');
    });
    await tap();
    expect(data().settings).toMatchObject({ note: 'newer', league: 'nrl' });
    expect(due()).not.toBeNull();
  });
});

describe('pictures', () => {
  const real = Date.now;
  let now = 0;
  beforeEach(() => {
    now = real();
    Date.now = () => now;
  });
  afterEach(() => void (Date.now = real));
  const get = (src: string) => images.load('http://x/', src).file;

  test('one that’s here is kept', async () => {
    const first = await get('/a');
    expect(first).toEndWith('.png');
    now += 30 * 60_000;
    expect(await get('/a')).toBe(first);
    expect(asked).toEqual(['picture /a']);
  });

  test('one that didn’t come is tried again soon, then less often', async () => {
    missing.add('/b');
    const waits: number[] = [];
    for (let i = 0; i < 4; i++) {
      const entry = images.load('http://x/', '/b');
      expect(await entry.file).toBeNull();
      // Shown somewhere else meanwhile: not asked for again yet.
      expect(images.load('http://x/', '/b')).toBe(entry);
      waits.push((entry.againAt! - now) / 1000);
      now = entry.againAt!;
    }
    expect(waits).toEqual([10, 60, 300, 3600]);
    expect(asked).toHaveLength(4);
    missing.clear();
    expect(await get('/b')).toEndWith('.png');
  });
});

test('a card for a newer CardKit is off until you say otherwise, each time', () => {
  const { getState } = store.useRemoteStore;
  const offers = (kit: number) => getState().redescribe('s', { name: null, cards: [describeCard('', kit)] });
  const gap = () => store.sourceOf(root.cards[0]).gap;
  offers(1);
  expect(gap()).toBeNull();
  offers(4);
  expect(gap()).toBe('newer');
  getState().setNewer('s', 'k', true);
  expect(gap()).toBeNull();
  offers(5);
  expect(gap()).toBe('newer');
  getState().setNewer('s', 'k', true);
  getState().setNewer('s', 'k', false);
  expect(gap()).toBe('newer');
  offers(3);
  expect(gap()).toBeNull();
  // An answer can turn out to be for a newer one.
  getState().setKit('http://x/', 'k', 7);
  expect(gap()).toBe('newer');
});
