/** The three kits, held to the same card (cards/everything.*) and to each other. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { parseActions, parseCard, parseDescription, parseGlance, parseMore, parseOptions, parsePage, parseReply, parseStored, settingValues } from '../../src/external/format';
import { card, Cards, makeKey, text } from '../card-kits/leafcards';
import { everything } from './cards/everything';
import { checkCards, clean, event, has, HERE, inView, kotlin, pythonServer, startKotlin } from './helpers';

type Ask = (path: string, question: object) => Promise<string | null>;
const SETTINGS = { many: ['b'], list: [], number: 8 };
/** What each kit answered, to compare at the end. */
const said: Record<string, Record<string, unknown>> = {};

const overHttp =
  (address: string): Ask =>
  async (path, question) => {
    const response = await fetch(`${address}/${path}`, { method: 'POST', body: JSON.stringify(question) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Answered ${response.status}`);
    expect(response.headers.get('content-type')).toContain('xml');
    return response.text();
  };

const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: everything().fetch });
afterAll(() => server.stop(true));

const KITS: { name: string; here: boolean; start: () => Promise<{ ask: Ask; address?: string }> }[] = [
  { name: 'TypeScript', here: true, start: async () => ({ ask: overHttp(`http://127.0.0.1:${server.port}`), address: `http://127.0.0.1:${server.port}` }) },
  {
    name: 'Python',
    here: has.python,
    start: async () => {
      const address = await pythonServer((port) => [`${HERE}/cards/everything.py`, String(port)]);
      return { ask: overHttp(address), address };
    },
  },
  { name: 'Kotlin', here: !!kotlin, start: async () => ({ ask: await startKotlin() }) },
];

for (const { name, here, start } of KITS) {
  describe.skipIf(!here)(`the ${name} kit`, () => {
    let raw: Ask;
    let address: string | undefined;
    const answers: Record<string, unknown> = (said[name] = {});
    beforeAll(async () => {
      ({ ask: raw, address } = await start());
    }, 180_000);

    /** Asks as Leaf does, and expects an answer Leaf ignores nothing of. */
    const ask = async <T>(path: string, question: object, parse: (xml: string) => T): Promise<T> => {
      const xml = await raw(path, { version: 3, settings: SETTINGS, state: null, ...question });
      expect(xml).not.toBeNull();
      return clean(xml!, parse);
    };
    const render = () => ask('all', { ask: 'render' }, parseCard);

    test('describes its cards', async () => {
      const { cards, ...source } = await ask('', { ask: 'describe' }, parseDescription);
      // An app's name and icon are Android's to give.
      expect(source).toEqual(address ? { name: 'Test & co', image: '/icon.png' } : { name: null, image: null });
      expect(cards[0]).toMatchObject({ kind: 'all', kit: 3, half: true, glance: true, assistant: true, stores: true });
      expect(cards[0].settings.map((field) => field.type)).toEqual(['section', 'many', 'list', 'time', 'date', 'number', 'choice', 'text', 'switch', 'button', 'note']);
      expect(settingValues(cards[0].settings, {})).toEqual({ many: ['b'], list: [], time: '07:30', date: '', number: 8, choice: 'y', text: 'hi', switch: true });
      answers.cards = cards;
    });

    test('writes every part so that Leaf reads all of it', async () => {
      const answer = await render();
      const parts = inView(answer, 'expanded').children;
      expect(parts.map((part: any) => part.type)).toEqual(['text', 'icon', 'badge', 'row', 'column', 'grid', 'box', 'chart', 'time', 'image', 'list', 'list', 'button', 'button', 'switch', 'choice', 'slider', 'stepper', 'input', 'link']);
      // Escaped, a control character and half an emoji left out, and the line break kept.
      expect(parts[0].text).toBe('<&"> \né😀');
      expect(answer).toMatchObject({ summary: '0', state: '0', refreshAfter: 60 });
      expect([inView(answer, 'half').text, inView(answer, 'fullscreen').text]).toEqual(['half', 'full']);
      answers.card = answer;
    });

    test('has pages, along with the card and by themselves', async () => {
      expect((await render()).pages!['story/1'].title).toBe('One');
      const page = (name: string, more: object = {}) => ask('all/page', { ask: 'page', page: name, ...more }, parsePage);
      const story = await page('story/a/b');
      expect(story.title).toBe('Story a/b');
      answers.page = story;
      expect(await page('story/gone')).toMatchObject({ status: 'error' });
      expect(await page('constructor')).toMatchObject({ status: 'error' });
      expect(await page('story/1', event('delete-1', 'delete'))).toMatchObject({ go: 'back', message: 'Deleted' });
    });

    test('has lists that go on', async () => {
      const more = (from: string) => ask('all/more', { ask: 'more', list: 'feed', from, page: null }, parseMore);
      expect(await more('1')).toMatchObject({ next: '2', items: [{ title: 'item 1', tap: { open: 'story/9' } }] });
      expect((await more('2')).next).toBeNull();
    });

    test('looks up what a setting can be, going by the others', async () => {
      const { options } = await ask('all/options', { ask: 'options', key: 'list', query: 'q' }, parseOptions);
      expect(options).toEqual([{ value: 'q1', label: 'Found q', detail: 'd', icon: 'star' }]);
    });

    test('changes settings after a tap, and only then', async () => {
      expect((await ask('all', event('reset-1', 'reset'), parseCard)).save).toEqual({ many: [], list: [{ value: 'z', label: 'Zed' }], time: [{ value: '08:00', label: '08:00' }] });
      expect((await render()).save).toEqual({});
    });

    test('has something for At a Glance and Leaf Assistant', async () => {
      answers.glance = await ask('all/ataglance', { ask: 'ataglance' }, parseGlance);
      expect(answers.glance).toMatchObject({ items: [{ id: 'g', title: 'Glance', button: { label: 'Go', tap: { action: 'go' } } }] });
      answers.actions = await ask('all/assistant', { ask: 'actions' }, parseActions);
      expect(answers.actions).toMatchObject([{ id: 'hi', confirm: 'Sure?' }]);
      expect(await ask('all/assistant', { ask: 'run', id: 'run-1', action: 'hi', inputs: { name: '<Sam>' } }, parseReply)).toEqual({ say: 'Hi <Sam>', lines: ['line'] });
    });

    test('does a tap that’s sent twice once', async () => {
      const add = () => ask('all', event('add-1', 'add'), parseCard);
      expect((await add()).summary).toBe('1');
      const again = await add();
      expect(again.summary).toBe('1');
      expect(inView(again, 'collapsed').text).toBe('none b');
    });

    test('does a tap that failed when it’s tried again', async () => {
      await expect(raw('all', { version: 3, settings: SETTINGS, state: null, ...event('crash-1', 'crash') })).rejects.toThrow();
      const again = await ask('all', event('crash-1', 'crash'), parseCard);
      expect(inView(again, 'collapsed').text).toBe('crash b');
    });

    test('says what it keeps, and erases only what it may', async () => {
      const data = (clear: string[]) => ask('all/data', { ask: 'data', clear }, parseStored);
      expect(await data([])).toEqual([
        { id: 'count', title: 'Count', text: '1 kept', size: 12, clearable: true },
        { id: 'log', title: 'Log', text: 'fixed', size: null, clearable: false },
      ]);
      expect((await data(['count', 'log', 'nothing'])).map((item) => item.text)).toEqual(['0 kept', 'fixed']);
    });

    test('has nothing at an address that isn’t there', async () => {
      for (const path of ['zzz', 'all/zzz', 'constructor']) expect(await raw(path, { version: 3, settings: {}, state: null })).toBeNull();
    });

    test('passes the checker', async () => {
      // An app can’t be asked from here.
      if (address) expect((await checkCards(address)).out).toContain('All good.');
    });
  });
}

test('the kits say the same', () => {
  const [first, ...others] = KITS.filter((kit) => kit.here);
  for (const other of others) expect(said[other.name]).toEqual(said[first.name]);
});

test.skipIf(!kotlin)('a private app answers only Leaf', async () => {
  const ask = await startKotlin();
  expect(await ask('secret', { ask: 'render' }, 'private')).toContain('secret');
  expect(await ask('secret', { ask: 'render' }, 'private', 'com.example.nosy')).toBeNull();
  expect(await ask('', { ask: 'describe' }, 'private', 'com.example.nosy')).toBeNull();
}, 180_000);

test('the TypeScript kit: paths, and keys that can’t be right', async () => {
  const at = (cards: Cards, path: string) => cards.fetch(new Request(`http://x${path}`, { method: 'POST', body: '{"ask":"describe"}' }));
  const cards = new Cards('x', { base: '/here' }).card('a', { title: 'A' }, () => card({}, text('a')));
  expect((await at(cards, '/here')).status).toBe(200);
  expect((await at(cards, '/here/a')).status).toBe(200);
  expect((await at(cards, '/elsewhere')).status).toBe(404);
  expect((await at(new Cards('x', { keys: [] }), '/')).status).toBe(401);
  expect(() => makeKey('Sam S')).toThrow();
  expect(() => new Cards('x', { keys: ['nope'] })).toThrow();
  expect(() => new Cards('x').card('../a', { title: 'A' }, () => card({}))).toThrow();
});
