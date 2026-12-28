/** The samples in the docs do what the docs say. When one is changed on purpose, change what's expected here too. */
import { describe, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseActions, parseCard, parseDescription, parseGlance, parseOptions, parseReply } from '../../src/external/format';
import { iconList } from '../../src/external/iconList';
import { blocksIn, blockWith, checkCards, compileKotlin, event, has, HERE, kotlin, partIn, python, pythonServer, read, ROOT, temporary } from './helpers';

const GUIDE = 'docs/MAKING_CARDS.md';
const REFERENCE = 'docs/EXTERNAL_CARDS.md';
const PYTHON_README = 'tools/card-kits/python/README.md';
const KITS_README = 'tools/card-kits/README.md';
const KIT = join(ROOT, 'tools/card-kits/leafcards.ts');

const folder = temporary();
const write = (name: string, code: string) => {
  const path = join(folder, name);
  writeFileSync(path, code);
  return path;
};

test('the JSON is JSON', () => {
  for (const block of [...blocksIn(GUIDE, 'json'), ...blocksIn(REFERENCE, 'json')]) JSON.parse(block);
});

test('the reference’s cards', () => {
  const xml = blocksIn(REFERENCE, 'xml');
  expect(parseDescription(blockWith(xml, '<cards version')).cards).toHaveLength(2);
  const card = parseCard(xml.find((block) => block.startsWith('<card '))!);
  expect(Object.keys(card.views)).toEqual(['half', 'collapsed', 'expanded']);
  expect(card.state).toBe('tab=incoming');
  expect(parseOptions(blockWith(xml, '<options')).options).toHaveLength(1);
  const [description, hello] = [...read(REFERENCE).matchAll(/new Response\('(.*?)'\)/g)].map((found) => found[1]);
  parseDescription(description);
  parseCard(hello);
});

describe('the guide', () => {
  const starting = (words: string) => blocksIn(GUIDE, 'xml').find((block) => block.startsWith(words))!;

  test('its XML', () => {
    expect(parseDescription(starting('<cards')).cards[0]).toMatchObject({ kind: 'water', half: true });
    expect(parseCard(starting('<card version')).pinned!.fraction).toBe(0.375);
    expect(parseDescription(`<cards version="1">${starting('<card kind')}</cards>`).cards[0].settings.map(({ type }) => type)).toEqual(['number', 'choice']);
    expect(parseGlance(starting('<ataglance')).items[0].button!.label).toBe('Had one');
    expect(parseActions(starting('<assistant'))).toHaveLength(2);
    expect(parseReply(starting('<reply')).lines).toEqual(['3 to go']);
  });

  test('every part in its table', () => {
    const parts = [...read(GUIDE).matchAll(/^\| [^|]+ \| `(<(?:text|icon|progress|time|list|image|divider|button|switch|input|link|grid|box|badge|stat|ring|chart|choice|slider|stepper).*?)`/gm)].map((found) => found[1]);
    expect(parts.length).toBeGreaterThanOrEqual(24);
    for (const part of parts) expect([part, partIn(part) !== null]).toEqual([part, true]);
  });

  test('its list of icons is Leaf’s', () => {
    const listed = /<summary>Icon names[\s\S]*?\n\n([\s\S]*?)\n\n/.exec(read(GUIDE))![1].replace(/`/g, '').split(' ');
    expect(listed.sort()).toEqual([...iconList].sort());
  });

  /** Drinks a glass, twice with the same id, and starts again. */
  async function tryWater(address: string): Promise<void> {
    const ask = async (question: object) => parseCard(await (await fetch(`${address}/water`, { method: 'POST', body: JSON.stringify({ version: 3, settings: {}, state: null, ...question }) })).text());
    expect((await ask({ ask: 'render' })).summary).toBe('0 of 8 glasses');
    await ask(event('drink-1', 'drink'));
    expect((await ask(event('drink-1', 'drink'))).summary).toBe('1 of 8 glasses');
    expect((await ask(event('reset-1', 'reset'))).pinned!.fraction).toBe(0);
  }
  const samples = blocksIn(GUIDE, 'python');

  test.skipIf(!has.python)('the water card by hand', async () => {
    await tryWater(await pythonServer((port) => [write('by_hand.py', blockWith(samples, 'BaseHTTP').replace('"0.0.0.0", 18081', `"127.0.0.1", ${port}`))]));
  });

  test.skipIf(!has.python)('the water card with the Python kit', async () => {
    const address = await pythonServer((port) => [write('with_kit.py', blockWith(samples, 'port=18081').replace('port=18081', `port=${port}, host="127.0.0.1"`))]);
    await tryWater(address);
    expect((await checkCards(address)).out).toContain('All good.');
  });

  test('the water card with the TypeScript kit', async () => {
    const { cards } = await import(write('water.ts', blocksIn(GUIDE, 'ts')[0].replace('./leafcards', KIT)));
    const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: cards.fetch });
    try {
      await tryWater(`http://127.0.0.1:${server.port}`);
    } finally {
      server.stop(true);
    }
  });

  test.skipIf(!has.python)('the stocks setting that searches', async () => {
    const address = await pythonServer((port) => [write('stocks.py', blockWith(samples, 'port=18084').replace('port=18084', `port=${port}, host="127.0.0.1"`))]);
    const { out } = await checkCards(address);
    expect(out).toContain('stocks/options\n  ✓ fine');
    expect(out).toContain('\n0 to fix');
  });

  test.skipIf(!kotlin)('its Kotlin compiles, against Android itself', async () => {
    const all = blocksIn(GUIDE, 'kotlin');
    const byHand = blockWith(all, ': ContentProvider()')
      .replace('package com.example.water', 'package byhand')
      .replace('import android.net.Uri', 'import android.content.pm.PackageManager\nimport android.net.Uri')
      .replace('  // A provider has to have these.', `${blockWith(all, 'isLeaf')}\n  // A provider has to have these.`);
    await compileKotlin([join(ROOT, 'tools/card-kits/LeafCards.kt'), write('ByHand.kt', byHand), write('WithKit.kt', blockWith(all, 'LeafCardProvider()'))], [kotlin!.android], join(folder, 'classes'));
  }, 180_000);
});

describe('the kits’ READMEs', () => {
  const samples = blocksIn(KITS_README, 'ts');
  /** Runs a sample on a port of its own. */
  const start = async (name: string, words: string) => {
    const code = blockWith(samples, words).replace('./leafcards', KIT).replace(/port: \d+/, "port: 0, hostname: '127.0.0.1'").replace('Bun.serve(', 'export const server = Bun.serve(');
    const { server } = await import(write(name, code));
    return { address: `http://127.0.0.1:${server.port}`, stop: () => server.stop(true) };
  };
  const post = (address: string, question: object = { ask: 'describe' }) => fetch(address, { method: 'POST', body: JSON.stringify({ version: 3, settings: {}, state: null, ...question }) });

  test('the jobs card', async () => {
    const { address, stop } = await start('jobs.ts', 'port: 18085');
    expect(await (await post(`${address}/jobs/page`, { ...event('done-1', 'done'), page: 'job/2' })).text()).toContain('go="back"');
    expect(await (await post(`${address}/jobs`, { settings: { most: 5 } })).text()).toContain('1 to do');
    expect((await checkCards(address)).out).toContain('All good.');
    stop();
  });

  test('two servers on one port, one of them locked', async () => {
    const { address, stop } = await start('two.ts', 'port: 18086');
    expect((await post(address)).status).toBe(200);
    expect((await post(`${address}/private`)).status).toBe(401);
    expect((await post(`${address}/private/secret`)).status).toBe(401);
    stop();
  });

  test.skipIf(!has.python || !has.flask)('the Python one, with Flask', async () => {
    const { code, out } = await python([join(HERE, 'python_readme.py'), join(ROOT, PYTHON_README)]);
    expect([code, out]).toEqual([0, 'fine\n']);
  });
});

test('links and files in the docs are there', async () => {
  const docs = [GUIDE, REFERENCE, 'docs/EXTERNAL_CARDS_CODE.md', 'docs/LEAFDESK_PROTOCOL.md', 'docs/LEAFDESK_NOTES.md', 'docs/LEAF_INSTALLER.md', 'docs/README.md', 'docs/SHOWCASE.md', 'README.md', 'CONTRIBUTING.md', 'SECURITY.md', 'THIRD_PARTY.md', KITS_README, PYTHON_README, 'tools/card-tests/README.md', 'tools/card-kits/starter/README.md'];
  const without = (path: string) => read(path).replace(/```[\s\S]*?```/g, '');
  const headings = (path: string) => [...without(path).matchAll(/^#+ (.*)$/gm)].map(([, heading]) => heading.trim().toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replace(/ /g, '-'));
  const broken: string[] = [];
  for (const doc of docs) {
    for (const [, link] of without(doc).matchAll(/\]\(([^)]+)\)/g)) {
      if (/^https?:/.test(link)) continue;
      const [path, heading] = link.split('#');
      const target = path ? join(doc, '..', path) : doc;
      const there = await Bun.file(join(ROOT, target)).stat().then(() => true, () => false);
      if (!there || (heading && !headings(target).includes(heading))) broken.push(`${doc}: ${link}`);
    }
  }
  expect(broken).toEqual([]);
});
