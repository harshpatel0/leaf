import { expect, test } from 'bun:test';
import { Glob } from 'bun';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { NEWEST_LEAF, REPO, SITE } from '../../src/consts/links';

import { ABOUT_DESK, ABOUT_INSTALLER, ABOUT_RUNTIME, IN, ROOT } from './release';

const [owner, name] = REPO.replace('https://github.com/', '').split('/');
const LOOKED_IN = ['*.md', 'docs/*.md', 'site/**/*.html', 'site/**/*.js', 'site/**/*.ts', 'src/consts/*.ts', '.github/**/*.yml', '.github/**/*.md'];
const places = LOOKED_IN.flatMap((where) => [...new Glob(where).scanSync({ cwd: ROOT, dot: true })]).filter((path) => !path.includes('dist/'));
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

test('the desktop apps look for updates where they’re put', () => {
  const [desk, installer, runtime] = ['desktop/src-tauri', 'desktop/installer/src-tauri', 'desktop/runtime/src-tauri'].map((path) => JSON.parse(read(`${path}/tauri.conf.json`)).plugins.updater);
  expect(desk.endpoints).toEqual([`${REPO}/releases/latest/download/leafdesk.json`]);
  expect(installer.endpoints).toEqual([`${REPO}/releases/latest/download/leaf-installer.json`]);
  expect(installer.pubkey).toBe(desk.pubkey);
  expect(runtime.endpoints).toEqual([`${REPO}/releases/latest/download/${ABOUT_RUNTIME}`]);
  expect(runtime.pubkey).toBe(desk.pubkey);
  expect(SITE).toBe(`https://${owner}.github.io/${name}`);
});

test('Leaf Installer looks for Leaf there too', () => {
  const rust = read('desktop/installer/src-tauri/src/leaf.rs');
  expect(rust).toContain(`NEWEST: &str = "${NEWEST_LEAF}"`);
  expect(rust).toContain(`FROM: &str = "${REPO}/releases/download/"`);
});

test('downloads anywhere in the repo have a name that the latest release has, which is always a Leaf', () => {
  const names = new Set<string>([...IN.leaf, 'leaf.json', ABOUT_DESK, ABOUT_INSTALLER, ABOUT_RUNTIME, 'SHA256SUMS.txt']);
  expect(places.length).toBeGreaterThan(10);
  for (const path of places) for (const [, file] of read(path).matchAll(/releases\/latest\/download\/([\w.-]+)/g)) expect([path, names.has(file)]).toEqual([path, true]);
});

test('nothing points at the repo by another name', () => {
  for (const path of places)
    for (const [link] of read(path).matchAll(/https:\/\/github\.com\/harshpatel0\/[\w-]+/g)) expect([path, link]).toEqual([path, REPO]);
});

test('Leaf Installer for Android looks where Leaf does', () => {
  const read = (path: string) => readFileSync(join(ROOT, 'tools/android-installer', path), 'utf8');
  expect(read('res/values/values.xml')).toContain(`>${NEWEST_LEAF}<`);
  expect(read('src/com/harshpatel/leaf/installer/Installer.java')).toContain(`"${REPO}/releases/download/"`);
});
