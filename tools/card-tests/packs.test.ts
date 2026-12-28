import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { parseCard, withNotes } from '../../src/external/format';
import {
  answerFromCode,
  codeScript,
  fetchesIn,
  fileFor,
  isText,
  readMetadata,
  readPack,
  singleCardFiles,
  unfenced,
  wrapperOf,
  type Fetch,
  type PackHost,
} from '../../src/external/packFormat';

const EXAMPLES = join(import.meta.dir, '../card-packs');
const CARD = '<card version="3" title="Bin day"><text>Sunday</text></card>';
const LIST = '<cards version="3"><card kind="a" title="A"/></cards>';
const meta = (more: object = {}) => JSON.stringify({ name: 'Mine', ...more });
const pack = (files: Record<string, string>, extra: string[] = []) => readPack([...Object.keys(files), ...extra], files);

/** An example's folder as Leaf would have it after unzipping. */
function folder(name: string) {
  const at = join(EXAMPLES, name);
  const names = (readdirSync(at, { recursive: true }) as string[]).filter((file) => statSync(join(at, file)).isFile());
  const files = Object.fromEntries(names.filter(isText).map((file) => [file, readFileSync(join(at, file), 'utf8')]));
  return { names, files };
}

/** The sandbox, stood in for by this one. */
const run = async (script: string) => String((0, eval)(script));
const context = { version: 3, ask: 'render', card: 'c', settings: {}, state: null, locale: 'en-AU', timeZone: 'Australia/Perth' };

describe('one XML file', () => {
  test('becomes a pack of one card', () => {
    const files = singleCardFiles(CARD);
    const read = readPack(Object.keys(files), files);
    expect(read.meta.name).toBe('Bin day');
    expect(read.code).toBe(false);
    expect(read.description.cards).toMatchObject([{ kind: 'card', title: 'Bin day' }]);
  });
  test('a title can’t break out of what’s written for it', () => {
    const files = singleCardFiles('<card version="3" title="&quot;/&gt;&lt;card kind=&quot;x"><text>a</text></card>');
    expect(readPack(Object.keys(files), files).description.cards).toHaveLength(1);
  });
  test('needs a title, and to be a card', () => {
    expect(() => singleCardFiles('<card><text>a</text></card>')).toThrow('title');
    expect(() => singleCardFiles(LIST)).toThrow('zip');
  });
  test('can be pasted in a code block', () => {
    expect(unfenced(`\`\`\`xml\n${CARD}\n\`\`\`\n`)).toBe(CARD);
    expect(unfenced(CARD)).toBe(CARD);
  });
});

describe('a zip', () => {
  const good = { 'metadata.json': meta(), 'cards.xml': LIST, 'a.xml': CARD };
  test('reads', () => expect(pack(good, ['pictures/a.png']).meta.name).toBe('Mine'));
  test('with its folder zipped too', () => {
    expect(wrapperOf(['x/metadata.json', 'x/cards.xml'])).toBe('x/');
    expect(wrapperOf(['metadata.json', 'x/a.png'])).toBe('');
  });
  test('needs metadata.json and cards.xml', () => {
    expect(() => pack({ 'cards.xml': LIST })).toThrow('metadata.json');
    expect(() => pack({ 'metadata.json': meta() })).toThrow('cards.xml');
    expect(() => readMetadata('{}')).toThrow('name');
  });
  test('a card can’t take the list’s own file', () => expect(() => pack({ ...good, 'cards.xml': LIST.replace('kind="a"', 'kind="cards"') })).toThrow('kind'));
  test('turns away files it doesn’t know, and code anywhere else', () => {
    expect(() => pack(good, ['run.apk'])).toThrow('doesn’t take');
    expect(() => pack({ ...good, 'other.js': '1' })).toThrow('pack.js');
  });
  test('has to say it has code', () => {
    expect(() => pack({ ...good, 'pack.js': '' })).toThrow('permissions');
    expect(pack({ ...good, 'metadata.json': meta({ permissions: ['code'] }), 'pack.js': '' }).code).toBe(true);
  });
  test('asks for nothing this Leaf can’t show you', () => expect(() => readMetadata(meta({ permissions: ['contacts'] }))).toThrow('contacts'));
  test('a mistake in any card is found before it’s added', () => expect(() => pack({ ...good, 'a/pages/x.xml': '<page>' })).toThrow('a/pages/x.xml'));
});

describe('sites', () => {
  const asking = (sites: unknown, permissions = ['code', 'internet']) => () => readMetadata(meta({ permissions, sites }));
  test('public names', () => expect(asking(['api.example.com'])().sites).toEqual(['api.example.com']));
  test('nothing on your own network, by number, or everything', () => {
    for (const site of ['localhost', '192.168.1.1', 'nas.local', 'router.home.arpa', 'box.ts.net', 'homeserver', '*.example.com', 'https://example.com', 'example.com:8443']) expect(asking([site])).toThrow();
  });
  test('go with the permission', () => {
    expect(asking(['a.com'], ['code'])).toThrow('together');
    expect(asking(undefined)).toThrow('together');
  });
});

describe('what code can have fetched', () => {
  const ask = (...wanted: unknown[]) => fetchesIn(`\u0001${JSON.stringify(wanted)}`, ['api.example.com']);
  test('its own sites over https', () => expect(ask('https://api.example.com/a')).toEqual([{ url: 'https://api.example.com/a', method: 'GET', headers: {}, body: undefined }]));
  test('nowhere else', () => {
    for (const url of ['http://api.example.com/', 'https://evil.com/', 'https://api.example.com.evil.com/', 'https://api.example.com@evil.com/', 'https://api.example.com:8443/', 'file:///etc/hosts']) expect(() => ask(url)).toThrow();
  });
  test('without the phone’s own headers', () => expect(ask({ url: 'https://api.example.com/', headers: { Cookie: 'x', Host: 'evil.com', 'X-Key': 'y' } })![0].headers).toEqual({ 'X-Key': 'y' }));
  test('not too much of it', () => {
    expect(() => ask(...Array(6).fill('https://api.example.com/'))).toThrow();
    expect(() => ask({ url: 'https://api.example.com/', method: 'POST', body: 'x'.repeat(20_000) })).toThrow('too much');
  });
});

describe('running code', () => {
  const fetched: Fetch[] = [];
  const host: PackHost = { run, fetchSite: async (wanted) => (fetched.push(wanted), { url: wanted.url, status: 200, body: 'hi' }) };
  const allowed = { sites: ['api.example.com'], online: true };
  const wants = `function answer(path, r) { return r.fetched ? '<card><text>' + r.fetched[0].body + '</text></card>' : { fetch: ['https://api.example.com/'] }; }`;

  test('the question gets there as it was', async () => {
    const code = `function answer(path, r) { return path + '|' + r.settings.name; } // a comment at the end`;
    expect(await run(codeScript(code, 'a/page', { settings: { name: '"\u2028\\`${x}' } }))).toBe('a/page|"\u2028\\`${x}');
  });
  test('asks, is fetched for, and answers', async () => expect(await answerFromCode(wants, 'a', context, allowed, host)).toBe('<card><text>hi</text></card>'));
  test('nothing is fetched while the internet is off', async () => {
    fetched.length = 0;
    await expect(answerFromCode(wants, 'a', context, { ...allowed, online: false }, host)).rejects.toThrow('switched off');
    expect(fetched).toHaveLength(0);
  });
  test('can’t go on asking', async () => {
    await expect(answerFromCode(`function answer() { return { fetch: ['https://api.example.com/'] }; }`, 'a', context, allowed, host)).rejects.toThrow('kept asking');
  });
  test('nothing back leaves it to the files', async () => expect(await answerFromCode('function answer() {}', 'a', context, allowed, host)).toBe(''));
});

test('each question has a file', () => {
  expect(fileFor('', { ask: 'describe' })).toBe('cards.xml');
  expect(fileFor('a', { ask: 'render' })).toBe('a.xml');
  expect(fileFor('a/page', { ask: 'page', page: 'story/12' })).toBe('a/pages/story/12.xml');
  expect(fileFor('a/assistant', { ask: 'run' })).toBeNull();
});

describe('the examples', () => {
  test('bin-day.xml', () => {
    const files = singleCardFiles(readFileSync(join(EXAMPLES, 'bin-day.xml'), 'utf8'));
    expect(readPack(Object.keys(files), files).meta.name).toBe('Bin day');
    expect(withNotes(() => parseCard(files['card.xml'])).notes).toEqual([]);
  });
  test('weather', async () => {
    const { names, files } = folder('weather');
    const { meta: about } = readPack(names, files);
    const reply = JSON.stringify({ current: { temperature_2m: 21.4 } });
    const xml = await answerFromCode(files['pack.js'], 'weather', context, { sites: about.sites, online: true }, { run, fetchSite: async ({ url }) => ({ url, status: 200, body: reply }) });
    expect(parseCard(xml).summary).toBe('21° in Perth');
  });
  test('probe', async () => {
    const { names, files } = folder('probe');
    readPack(names, files);
    const xml = await answerFromCode(files['pack.js'], 'probe', context, { sites: [], online: false }, { run, fetchSite: async () => ({ url: '', status: 0, body: '' }) });
    expect(withNotes(() => parseCard(xml)).notes).toEqual([]);
  });
});
