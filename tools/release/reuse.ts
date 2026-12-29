/**
 * A desktop app that would come out as the last one did isn't built again: its files are copied from that release. What goes into each is made
 * into one number, kept in its update file as `inputs`. docs/RELEASING.md.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { REPO } from '../../src/consts/links';

import { ABOUT_DESK, ABOUT_INSTALLER, ABOUT_RUNTIME, FILES, isSigned, type Manifest, ROOT, tagIn, updaterKey } from './release';

export const APPS = {
  LeafDesk: { about: ABOUT_DESK, folder: 'desktop', crate: 'leafdesk', files: [FILES.deskWindows, FILES.deskAppImage, FILES.deskDeb, FILES.deskRpm, FILES.deskMac, FILES.deskMacUpdate] },
  'Leaf Installer': { about: ABOUT_INSTALLER, folder: 'desktop/installer', crate: 'leaf-installer', files: [FILES.installerWindows, FILES.installerAppImage, FILES.installerDeb, FILES.installerRpm, FILES.installerMac, FILES.installerMacUpdate] },
  'Leaf Runtime': { about: ABOUT_RUNTIME, folder: 'desktop/runtime', crate: 'leaf-runtime', files: [FILES.runtimeWindows, FILES.runtimeAppImage, FILES.runtimeDeb, FILES.runtimeRpm, FILES.runtimeMac, FILES.runtimeMacUpdate] },
} as const;
export type Desktop = keyof typeof APPS;

/** What the file of a built app is named by: `inputs`, and the version it says it is. */
export type Built = Record<string, { inputs?: string; version?: string }>;

/** Beside the files that were copied, with the version each says it is. */
export const KEPT = 'kept.json';

/** How every one of them is built, whatever's in it. */
const HOW = ['.github/workflows/release.yml', 'tools/release/collect.sh', 'updates.ts', 'desktop/tools/get-adb.mjs', 'desktop/src-tauri/tools/NOTICE.txt', 'desktop/mac_menu.rs'];

function run(command: string[], cwd = ROOT): string {
  const { exitCode, stdout, stderr } = Bun.spawnSync(command, { cwd });
  if (exitCode !== 0) throw new Error(`${command.slice(0, 2).join(' ')}: ${stderr}`);
  return stdout.toString();
}

const everyFile = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? everyFile(join(folder, one.name)) : [join(folder, one.name)]));

/** One number for these files and words. The same whatever order they're given in. */
export function numberOf(parts: [name: string, bytes: Uint8Array | string][]): string {
  const hash = createHash('sha256');
  for (const [name, bytes] of [...parts].sort(([a], [b]) => (a < b ? -1 : 1))) hash.update(`${name}\0${createHash('sha256').update(bytes).digest('hex')}\n`);
  return hash.digest('hex');
}

/** What goes into an app: its window as built, its Rust and that of ours it uses, the crates it takes from others, and how it's built. */
export function inputs(app: Desktop): string {
  const { folder, crate } = APPS[app];
  run([process.execPath, 'run', 'build:ui'], join(ROOT, folder));
  const tree = run(['cargo', 'tree', '--locked', '-p', crate, '--target', 'all', '-e', 'normal,build', '--prefix', 'none', '--format', '{p} {f}'], join(ROOT, 'desktop'));
  const lines = [...new Set(tree.split('\n').map((line) => line.replace(/ \(\*\)$/, '').trim()).filter(Boolean))].sort();
  // Ours say where they are.
  const ours = lines.flatMap((line) => /\((\/[^)]+|[A-Z]:[^)]+)\)/.exec(line)?.[1] ?? []).map((path) => relative(ROOT, path));
  const tracked = run(['git', 'ls-files', '-z', '--', ...ours, ...HOW]).split('\0').filter(Boolean);
  const window = join(ROOT, folder, 'dist');
  return numberOf([
    ...tracked.map((path): [string, Uint8Array] => [path, readFileSync(join(ROOT, path))]),
    ...everyFile(window).map((path): [string, Uint8Array] => [`window/${relative(window, path)}`, readFileSync(path)]),
    ['crates', lines.map((line) => line.replace(/ \((\/|[A-Z]:)[^)]+\)/, '')).join('\n')],
    // Leaf Installer checks Leaf against the key in LeafDesk's settings.
    ['key', updaterKey()],
    ['tauri', JSON.parse(readFileSync(join(ROOT, 'node_modules/@tauri-apps/cli/package.json'), 'utf8')).version],
  ]);
}

/** Whether the last one out was made from the same. */
export const same = (last: Partial<Manifest> | null, now: string): boolean => Boolean(last?.inputs) && last?.inputs === now;

/** A file of the latest release. None: there's no release, or it hasn't got it. */
function latest(name: string): Manifest | null {
  const { exitCode, stdout } = Bun.spawnSync(['gh', 'release', 'download', '--pattern', name, '--output', '-'], { cwd: ROOT });
  return exitCode === 0 ? (JSON.parse(stdout.toString()) as Manifest) : null;
}

/** Which of these have to be built, which can be copied, and each one's number. */
export function plan(apps: Desktop[], real: boolean): { build: Desktop[]; keep: Desktop[]; inputs: Built } {
  const made: Built = {};
  const keep = apps.filter((app) => {
    const { about } = APPS[app];
    const now = inputs(app);
    made[about] = { inputs: now };
    return real && same(latest(about), now);
  });
  return { build: apps.filter((app) => !keep.includes(app)), keep, inputs: made };
}

/** Gets the files of the apps that weren't built, checked, with their signatures, as if they just had been. */
export function copy(apps: Desktop[], to: string): void {
  const kept: Record<string, string> = {};
  for (const app of apps) {
    const { about, files } = APPS[app];
    const last = latest(about);
    if (!last) throw new Error(`The latest release has no ${about} any more`);
    const tag = tagIn(last);
    run(['gh', 'release', 'download', tag, '--dir', to, '--clobber', ...[...files, 'SHA256SUMS.txt'].flatMap((name) => ['--pattern', name])]);
    const sums = readFileSync(join(to, 'SHA256SUMS.txt'), 'utf8');
    for (const name of files) {
      if (!existsSync(join(to, name))) throw new Error(`${tag} has no ${name}`);
      const bytes = readFileSync(join(to, name));
      if (!sums.includes(`${createHash('sha256').update(bytes).digest('hex')}  ${name}\n`)) throw new Error(`${name} on ${tag} isn't the one that was released`);
      const signature = Object.values(last.platforms).find(({ url }) => url === `${REPO}/releases/download/${tag}/${name}`)?.signature;
      if (signature === undefined) continue;
      if (!isSigned(bytes, signature, updaterKey())) throw new Error(`${name} on ${tag} isn't the one that was signed`);
      writeFileSync(join(to, `${name}.sig`), signature);
    }
    kept[about] = last.version;
    console.log(`${app} ${last.version} is copied from ${tag}`);
  }
  // Written over by the next step, with this release's own.
  rmSync(join(to, 'SHA256SUMS.txt'));
  writeFileSync(join(to, KEPT), JSON.stringify(kept));
}
