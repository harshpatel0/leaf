/** The kits' fixed lists are written out in each language, so hold them to Leaf's own. */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

import { iconList } from '../../src/external/iconList';
import { HERE } from './helpers';

const read = (path: string) => readFileSync(`${HERE}/${path}`, 'utf8');
const quoted = (body: string) => [...body.matchAll(/['"]([\w-]+)['"]/g)].map((found) => found[1]).sort();
const format = read('../../src/external/format.ts');
const python = read('../card-kits/python/src/leafcards/choices.py');
const typescript = read('../card-kits/leafcards.ts');
const kotlin = read('../card-kits/LeafCards.kt');

/** The kits' name for a list, and Leaf's. */
const LISTS = {
  Style: 'STYLES', Tone: 'TONES', Size: 'SIZES', Gap: 'GAPS', Align: 'ALIGNS', TextAlign: 'TEXT_ALIGNS', ImageShape: 'SHAPES',
  ListLook: 'LOOKS', ChartType: 'CHARTS', ButtonKind: 'KINDS', TimeShow: 'SHOWS', Keyboard: 'KEYBOARDS', Status: 'STATUSES', Icon: null,
} as const;

describe('the kits’ choices are Leaf’s', () => {
  for (const [name, leafs] of Object.entries(LISTS)) {
    test(name, () => {
      const expected = leafs ? quoted(format.match(new RegExp(`const ${leafs} = \\[([^\\]]*)\\]`))![1]) : [...iconList].sort();
      expect(quoted(typescript.match(new RegExp(`export type ${name} =([^;]*);`))![1])).toEqual(expected);
      // Python says a chart is bars or not, and Kotlin does the same.
      if (name !== 'ChartType') expect(quoted(python.match(new RegExp(`^${name} = Literal\\[([^\\]]*)\\]`, 'm'))![1])).toEqual(expected);
      const enumerated = kotlin.match(new RegExp(`enum class ${name === 'TimeShow' ? 'Show' : name === 'ImageShape' ? 'Shape' : name}\\b[^{]*\\{([^}]*)\\}`));
      // Kotlin's text takes `Align`, and it has no enum for lists, charts or icons.
      if (enumerated && name !== 'Status') expect(enumerated[1].split(',').map((one) => one.trim().toLowerCase()).sort()).toEqual(expected);
    });
  }
});
