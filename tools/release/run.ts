/**
 * bun tools/release/run.ts check [tag]        every version agrees, and the tag is this Leaf's
 * bun tools/release/run.ts notes              what to write on the release
 * bun tools/release/run.ts finish <folder> <tag>   adds leaf.json, leafdesk.json, leaf-installer.json and SHA256SUMS.txt to the finished files
 */
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { DESK_CHANGELOG } from '../../desktop/ui/changelog';
import { CHANGELOG } from '../../src/consts/changelog';

import { ABOUT_LEAF, checkTag, FILES, manifests, notes, sums, versions } from './release';

const [what, ...args] = process.argv.slice(2);
const now = versions();

if (what === 'check') {
  if (args[0]) checkTag(args[0], now);
  console.log(`Leaf ${now.leaf}, LeafDesk ${now.desk}`);
} else if (what === 'notes') {
  console.log(notes(CHANGELOG[0], DESK_CHANGELOG[0], now));
} else if (what === 'finish' && args.length === 2) {
  const [folder, tag] = args;
  checkTag(tag, now);
  const made = manifests(folder, tag, now);
  for (const [name, json] of Object.entries(made)) writeFileSync(join(folder, name), `${JSON.stringify(json, null, 2)}\n`);
  rmSync(join(folder, ABOUT_LEAF));
  // They're in leafdesk.json and leaf-installer.json.
  for (const name of Object.values(FILES)) rmSync(join(folder, `${name}.sig`), { force: true });
  writeFileSync(join(folder, 'SHA256SUMS.txt'), sums(folder, [...Object.values(FILES), ...Object.keys(made)]));
} else {
  console.error('check [tag], notes, or finish <folder> <tag>');
  process.exit(1);
}
