/**
 * bun tools/release/licences.ts <file>: the licences of everything that ends up inside Leaf, LeafDesk, Leaf Installer and Leaf Runtime. Most ask for theirs
 * to come along. Needs `bun install` to have run, and cargo.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { ROOT } from './release';

interface Package {
  name: string;
  version: string;
  licence: string;
  texts: string[];
}

const LICENCE_FILE = /^(licen[cs]e|copying|notice|copyright|unlicense)/i;

const textsIn = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && LICENCE_FILE.test(entry.name) && !/\.(c|h|m)?[jt]sx?$|\.rs$/.test(entry.name))
    .map((entry) => readFileSync(join(folder, entry.name), 'utf8').replaceAll('\r\n', '\n').trim())
    .filter(Boolean);

/** Where `name` is for something in `from`, as Node looks for it. */
function find(name: string, from: string): string | null {
  for (let at = from; ; at = dirname(at)) {
    const folder = join(at, 'node_modules', name);
    if (existsSync(join(folder, 'package.json'))) return folder;
    if (at === dirname(at)) return null;
  }
}

/** What the apps depend on, and what that does. Tools for working on Leaf aren't in it. */
function fromNpm(): Package[] {
  const seen = new Map<string, Package>();
  const visit = (folder: string, mine: boolean) => {
    const about = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
    if (!mine) {
      if (seen.has(folder)) return;
      const licence = typeof about.license === 'string' ? about.license : (about.license?.type ?? about.licenses?.map((l: { type: string }) => l.type).join(' OR ') ?? 'not stated');
      seen.set(folder, { name: about.name, version: about.version, licence, texts: textsIn(folder) });
    }
    for (const name of Object.keys({ ...about.dependencies, ...about.optionalDependencies })) {
      const found = find(name, folder);
      if (found) visit(found, false);
    }
  };
  for (const app of ['', 'desktop', 'desktop/installer', 'desktop/runtime']) visit(join(ROOT, app), true);
  return [...seen.values()];
}

function fromCargo(): Package[] {
  const all = new Map<string, Package>();
  for (const target of ['x86_64-pc-windows-msvc', 'x86_64-unknown-linux-gnu', 'aarch64-apple-darwin', 'x86_64-apple-darwin']) {
    const said = execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', '--filter-platform', target], { cwd: join(ROOT, 'desktop'), encoding: 'utf8', maxBuffer: 1 << 28 });
    const { packages, resolve } = JSON.parse(said);
    const used = new Set(resolve.nodes.map((node: { id: string }) => node.id));
    for (const { id, name, version, license, manifest_path: manifest, source } of packages) {
      if (source && used.has(id)) all.set(id, { name, version, licence: license ?? 'not stated', texts: textsIn(dirname(manifest)) });
    }
  }
  return [...all.values()];
}

const RULE = '='.repeat(80);

/** One line for each, then each text once, with whose it is. */
function section(title: string, packages: Package[]): string {
  const sorted = [...new Map(packages.map((p) => [`${p.name} ${p.version}`, p])).entries()].sort(([a], [b]) => a.localeCompare(b, 'en'));
  const texts = new Map<string, string[]>();
  for (const [name, { texts: its }] of sorted) for (const text of its) texts.set(text, [...(texts.get(text) ?? []), name]);
  return [`${RULE}\n${title}\n${RULE}`, sorted.map(([name, { licence }]) => `${name}: ${licence}`).join('\n'), ...[...texts].map(([text, names]) => `${'-'.repeat(80)}\n${names.join(', ')}\n\n${text}`)].join('\n\n');
}

const file = (path: string) => readFileSync(join(ROOT, path), 'utf8').trim();

export function licences(): string {
  const [npm, cargo] = [fromNpm(), fromCargo()];
  const apache = cargo.flatMap(({ texts }) => texts).find((text) => /Apache License\s+Version 2\.0/.test(text) && text.includes('END OF TERMS AND CONDITIONS'));
  if (!apache) throw new Error('No crate has the Apache licence in it any more');
  return [
    'What Leaf, LeafDesk, Leaf Installer and Leaf Runtime are made with, and its licences. THIRD_PARTY.md in the source has the photos, icons and services.',
    `${RULE}\nLeaf, LeafDesk, Leaf Installer and Leaf Runtime\n${RULE}\n\n${file('ADDITIONAL_TERMS.md')}\n\n\n${file('LICENSE')}`,
    `${RULE}\nadb and scrcpy's server\n${RULE}\n\n${file('desktop/src-tauri/tools/NOTICE.txt')}`,
    `${RULE}\nGlacial Indifference\n${RULE}\n\n${file('assets/fonts/GlacialIndifference-LICENSE.txt')}`,
    `${RULE}\nAndroidX, Kotlin, Hermes and the other Android libraries, and Leaf Assistant's model\n${RULE}\n\nThey come from Maven, most of them under the Apache licence. The model was made with all-MiniLM-L6-v2, under the same one.\nHermes is under the MIT licence, © Meta Platforms, Inc. and affiliates.\n\n${apache}`,
    section('From npm', npm),
    section('From crates.io', cargo),
  ].join('\n\n\n') + '\n';
}

if (import.meta.main) {
  const [to] = process.argv.slice(2);
  if (!to) throw new Error('Say which file to write');
  writeFileSync(to, licences());
}
