/** Leaf Runtime's Playground shows everything the reference lists, and Leaf takes every example without a word. */
import { expect, test } from 'bun:test';

import { EXAMPLES, filesFor, PICTURE } from '../../desktop/runtime/ui/playground';
import { parseActions, parseCard, parseDescription, parseGlance, withNotes } from '../../src/external/format';
import { readPack } from '../../src/external/packFormat';
import { read } from './helpers';

const REFERENCE = 'docs/EXTERNAL_CARDS.md';

/** The names in the first column of the table under `heading`. */
const inTable = (heading: string) => [...read(REFERENCE).split(`\n## ${heading}\n`)[1].split('\n## ')[0].split('\n\n').map((block) => block.trim()).find((block) => block.startsWith('|'))!.matchAll(/^\| `([a-z]+)`/gm)].slice(heading.startsWith('4') ? 1 : 0).map((found) => found[1]);
const named = (group: (name: string) => boolean) => EXAMPLES.filter((one) => group(one.group)).map((one) => one.name);

test('every part and kind of setting in the reference', () => {
  const parts = inTable('2. Parts');
  const settings = inTable('4. Settings fields');
  expect(parts.length).toBeGreaterThanOrEqual(22);
  expect(settings.length).toBeGreaterThanOrEqual(8);
  for (const part of parts) expect(named((group) => group !== 'Settings')).toContain(part);
  for (const type of settings) expect(named((group) => group === 'Settings')).toContain(type);
});

test('each example is taken as it is', () => {
  for (const [nth, example] of EXAMPLES.entries()) {
    const { kind, files } = filesFor(example, example.xml, nth);
    readPack([...Object.keys(files), PICTURE], files);
    const parsed: [string, (xml: string) => unknown][] = [['cards.xml', parseDescription], [`${kind}.xml`, parseCard], [`${kind}/ataglance.xml`, parseGlance], [`${kind}/assistant.xml`, parseActions]];
    for (const [name, parse] of parsed) {
      if (!files[name]) continue;
      // The fallback example is a part Leaf doesn't know, on purpose.
      expect([example.id, withNotes(() => parse(files[name])).notes]).toEqual([example.id, []]);
    }
  }
});
