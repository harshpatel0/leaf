/** The examples in tools/: the server, News, and the Android app. */
import { afterAll, describe, expect, test } from 'bun:test';

import { parseActions, parseCard, parseDescription, parseGlance, parseReply, settingValues, type Part } from '../../src/external/format';
import { matchPhrase } from '../../src/external/phrases';
import { cards } from '../remote-cards/server';
import { checkCards, clean, event, inView, notesOn, read, run } from './helpers';

const typesIn = (part: any): Part['type'][] => [part.type, ...(part.children ?? []).flatMap(typesIn)];

describe('the example server', () => {
  const QUESTION = { settings: { warnAt: 85, tone: 'accent', more: true, name: '<b>&"' }, state: null };
  const ask = async (path: string, question: object = {}) => {
    const xml = await cards.answer(path, { ...QUESTION, ...question });
    expect(xml).not.toBeNull();
    return xml!;
  };

  test('each card draws in every view', async () => {
    const { cards: offered } = clean(await ask('/', { ask: 'describe' }), parseDescription);
    expect(offered.map(({ kind }) => kind)).toEqual(['disk', 'parts']);
    for (const { kind, settings } of offered) {
      const answer = parseCard(await ask(`/${kind}`, { ask: 'render', settings: settingValues(settings, {}) }));
      for (const view of ['collapsed', 'half', 'expanded', 'fullscreen'] as const) expect(inView(answer, view)).not.toBeNull();
    }
  });

  test('“Every part” has every part, across its tabs', async () => {
    const first = parseCard(await ask('/parts', { ask: 'render' }));
    const second = parseCard(await ask('/parts', { ...event('tab-1', 'tab', 'use'), state: first.state }));
    expect(inView(first, 'collapsed').children[0].children[0].text).toBe('Hello <b>&"');
    const all = new Set([...typesIn(inView(first, 'expanded')), ...typesIn(inView(second, 'expanded'))]);
    for (const type of ['grid', 'stat', 'ring', 'chart', 'badge', 'box', 'list', 'link', 'time', 'choice', 'slider', 'stepper', 'switch', 'input', 'divider'] as const) expect([type, all.has(type)]).toEqual([type, true]);
  });

  test('its card, its glance and its phrases know the same things', async () => {
    expect(clean(await ask('/parts/ataglance'), parseGlance).items[0].button!.tap.action).toBe('wave');
    expect(clean(await ask('/parts/ataglance', event('wave-1', 'wave')), parseGlance).items).toEqual([]);
    expect(parseGlance(await ask('/disk/ataglance', { settings: { warnAt: 0 } })).items).toHaveLength(1);
    expect(parseGlance(await ask('/disk/ataglance', { settings: { warnAt: 100 } })).items).toEqual([]);
    expect(clean(await ask('/parts/assistant', { ask: 'actions' }), parseActions).map(({ id, confirm }) => [id, !!confirm])).toEqual([['greet', false], ['wave', true]]);
    expect(parseReply(await ask('/parts/assistant', { ask: 'run', action: 'greet', inputs: { name: '<Sam>' } })).say).toBe('Hello, <Sam>!');
    expect(parseReply(await ask('/disk/assistant', { ask: 'run', action: 'constructor' })).say).toContain('any more');
  });

  test('passes the checker', async () => {
    const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: cards.fetch });
    afterAll(() => server.stop(true));
    expect((await checkCards(`http://127.0.0.1:${server.port}`)).out).toContain('All good.');
  });
});

test('News only asks the open internet', async () => {
  // On its own: it replaces `fetch` for the whole program. Every address here is a number, so nothing is looked up or sent.
  const addresses = ['http://127.0.0.1:1/', 'http://127.0.0.1/', 'https://192.168.1.1/', 'http://10.0.0.1/', 'http://169.254.169.254/', 'http://100.64.0.1/', 'http://172.16.0.1/', 'http://localhost/', 'http://[::1]/', 'file:///etc/passwd'];
  const { out } = await run([process.execPath, '-e', `await import('./tools/remote-cards/news.ts'); for (const address of ${JSON.stringify(addresses)}) console.log(await fetch(address).then(() => 'asked', (e) => e.message));`]);
  expect(out.trim().split('\n')).toEqual(addresses.map(() => 'Not on the open internet'));
});

describe('the example app', () => {
  // It's one Java file that writes XML by hand. Its strings and small methods are close enough to JavaScript to run here.
  const source = read('tools/app-cards/src/com/harshpatel/leafcards/example/LeafCards.java');
  const constant = (name: string): string => new Function(`return ${new RegExp(`String ${name} =\\s*([\\s\\S]*?);\\n`).exec(source)![1]}`)();
  const method = (name: string, given: Record<string, unknown>): string => {
    const body = new RegExp(`private String ${name}\\([^)]*\\)[^{]*\\{([\\s\\S]*?)\\n  \\}`).exec(source)![1];
    return new Function(...Object.keys(given), body.replace(/\b(int|String|boolean) (\w+) =/g, 'var $2 =').replace(/getContext\(\)/g, '0'))(...Object.values(given));
  };

  test('its cards draw', () => {
    expect(parseDescription(constant('DESCRIPTION')).cards).toMatchObject([
      { kind: 'counter', half: true, glance: true, assistant: true },
      { kind: 'battery', half: true, glance: false, assistant: true },
    ]);
    const counter = parseCard(method('counter', { step: 3, count: () => 10 }));
    expect(counter.summary).toBe('10');
    expect(Object.keys(counter.views)).toEqual(['half', 'collapsed', 'expanded']);
    expect(parseCard(method('battery', { level: () => 47, charging: () => false })).pinned!.fraction).toBe(0.47);
    expect(parseGlance(method('glance', { count: () => 10 })).items).toHaveLength(1);
    expect(parseGlance(method('glance', { count: () => 3 })).items).toEqual([]);
  });

  test('its phrases match', () => {
    const [add, howMany] = parseActions(constant('COUNTER_PHRASES'));
    expect(matchPhrase(add.phrases[0], 'please add 5 to the counter', 'variation')!.inputs).toEqual({ number: '5' });
    expect(matchPhrase(howMany.phrases[0], "what's the counter at", 'variation')).not.toBeNull();
    expect(parseActions(constant('BATTERY_PHRASES'))[0].phrases).toHaveLength(2);
  });
});

test('the checker says what’s wrong', async () => {
  expect(notesOn(() => parseCard('<card version="3"><hologram/><text>x</text></card>'))).toContain('hologram');
  const { code, out } = await checkCards('http://127.0.0.1:1');
  expect(code).toBe(1);
  expect(out).toContain('✗');
});
