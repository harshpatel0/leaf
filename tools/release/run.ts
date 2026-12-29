/**
 * bun tools/release/run.ts check [tag]        every version agrees, and the tag is for the Leaf or LeafDesk that's here. Says which: leaf, desk or both
 * bun tools/release/run.ts notes <tag>        what to write on the release
 * bun tools/release/run.ts plan <apps>        which of these desktop apps have to be built, as GitHub Actions' outputs (reuse.ts)
 * bun tools/release/run.ts copy <folder> <apps>   gets the ones that don't from the latest release (uses gh)
 * bun tools/release/run.ts finish <folder> <tag>   adds what the apps read to find it, and SHA256SUMS.txt, to the finished files
 * bun tools/release/run.ts published          once one is out: the latest is a Leaf, and leads to the newest LeafDesk (uses gh)
 * bun tools/release/run.ts packages <folder>  gets the newest .deb and .rpm of each app, for the Linux repos (uses gh)
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { DESK_CHANGELOG } from '../../desktop/ui/changelog';
import { CHANGELOG } from '../../src/consts/changelog';

import { packages, settle } from './published';
import { type Built, copy, KEPT, plan } from './reuse';
import { ABOUT_DESK, ABOUT_LEAF, checkTag, filesIn, manifests, notes, sums, TOGETHER, versions } from './release';

const [what, ...args] = process.argv.slice(2);
const now = versions();

if (what === 'check') {
  console.error(`Leaf ${now.leaf}, LeafDesk ${now.desk}`);
  if (args[0]) {
    const app = checkTag(args[0], now);
    console.log(app === 'leaf' && TOGETHER[args[0]] ? 'both' : app);
  }
} else if (what === 'notes' && args.length === 1) {
  const app = checkTag(args[0], now);
  console.log(notes(app, app === 'leaf' ? CHANGELOG[0] : DESK_CHANGELOG[0], now));
} else if (what === 'finish' && args.length === 2) {
  const [folder, tag] = args;
  const app = checkTag(tag, now);
  // INPUTS is `plan`'s, and `copy` leaves what it copied.
  const built: Built = JSON.parse(process.env.INPUTS || '{}');
  const kept = join(folder, KEPT);
  if (existsSync(kept)) {
    for (const [about, version] of Object.entries<string>(JSON.parse(readFileSync(kept, 'utf8')))) built[about] = { ...built[about], version };
    rmSync(kept);
  }
  const made = manifests(app, folder, tag, now, undefined, undefined, built);
  for (const [name, json] of Object.entries(made)) writeFileSync(join(folder, name), `${JSON.stringify(json, null, 2)}\n`);
  rmSync(join(folder, ABOUT_LEAF), { force: true });
  // They're in the files just written.
  for (const name of filesIn(app, tag)) rmSync(join(folder, `${name}.sig`), { force: true });
  // Not leafdesk.json, as the one on a Leaf release changes.
  writeFileSync(join(folder, 'SHA256SUMS.txt'), sums(folder, [...filesIn(app, tag), ...Object.keys(made).filter((name) => name !== ABOUT_DESK)]));
} else if (what === 'plan' && args.length === 1) {
  const { build, keep, inputs } = plan(JSON.parse(args[0]), process.env.REAL === 'true');
  console.log(`desktop=${JSON.stringify(build)}\nkeep=${JSON.stringify(keep)}\ninputs=${JSON.stringify(inputs)}`);
} else if (what === 'copy' && args.length === 2) {
  copy(JSON.parse(args[1]), args[0]);
} else if (what === 'published') {
  await settle();
} else if (what === 'packages' && args.length === 1) {
  await packages(args[0]);
} else {
  console.error('check [tag], notes <tag>, plan <apps>, copy <folder> <apps>, finish <folder> <tag>, published, or packages <folder>');
  process.exit(1);
}
