/** What a release is made of, and the checks on the way. .github/workflows/release.yml runs these through run.ts. */
import { createHash, createPublicKey, verify } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { CHANGELOG, type ChangeKind, type Release } from '../../src/consts/changelog';
import { DESK_CHANGELOG } from '../../desktop/ui/changelog';
import { REPO } from '../../src/consts/links';

export const ROOT = join(import.meta.dir, '../..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

/** What people download. The names never change, as links to the latest ones are made from them (site/, src/consts/links.ts). */
const LEAF_FILES = {
  leaf: 'Leaf.apk',
  /** Goes on first, and Leaf over it (tools/android-installer). */
  installerAndroid: 'Leaf-Installer-Android.apk',
  installerWindows: 'Leaf-Installer-Windows.exe',
  installerAppImage: 'Leaf-Installer-Linux.AppImage',
  installerDeb: 'Leaf-Installer-Linux.deb',
  installerRpm: 'Leaf-Installer-Linux.rpm',
  installerMac: 'Leaf-Installer-Mac.dmg',
  /** What a Mac updates itself from. */
  installerMacUpdate: 'Leaf-Installer-Mac.app.tar.gz',
  runtimeWindows: 'Leaf-Runtime-Windows.exe',
  runtimeAppImage: 'Leaf-Runtime-Linux.AppImage',
  runtimeDeb: 'Leaf-Runtime-Linux.deb',
  runtimeRpm: 'Leaf-Runtime-Linux.rpm',
  runtimeMac: 'Leaf-Runtime-Mac.dmg',
  runtimeMacUpdate: 'Leaf-Runtime-Mac.app.tar.gz',
  licences: 'LICENCES.txt',
} as const;
const DESK_FILES = {
  deskWindows: 'LeafDesk-Windows.exe',
  deskAppImage: 'LeafDesk-Linux.AppImage',
  deskDeb: 'LeafDesk-Linux.deb',
  deskRpm: 'LeafDesk-Linux.rpm',
  deskMac: 'LeafDesk-Mac.dmg',
  deskMacUpdate: 'LeafDesk-Mac.app.tar.gz',
  licences: 'LICENCES.txt',
} as const;
export const FILES = { ...LEAF_FILES, ...DESK_FILES } as const;

/** The apt and dnf repos (repos.sh), which the website unpacks. Both apps are in them, so they're made once a release is out, and go on the latest Leaf. */
export const LINUX_REPOS = 'Linux-Repos.tar';

/** Each app has releases of its own, unless they're in TOGETHER. Leaf Installer and Leaf Runtime come with Leaf. */
export type App = 'leaf' | 'desk';
export const IN: Record<App, string[]> = { leaf: Object.values(LEAF_FILES), desk: Object.values(DESK_FILES) };

/**
 * What Tauri's updater calls each desktop app: the system, the processor and the kind of package. Every one is given its own kind, so nothing
 * is listed without it (`linux-x86_64`), which would be offered to any other kind. A Mac's one file has both processors in it.
 */
const platforms = (windows: string, appImage: string, deb: string, rpm: string, mac: string) => ({
  'windows-x86_64-nsis': windows,
  'linux-x86_64-appimage': appImage,
  'linux-x86_64-deb': deb,
  'linux-x86_64-rpm': rpm,
  'darwin-aarch64-app': mac,
  'darwin-x86_64-app': mac,
});
const DESK = platforms(FILES.deskWindows, FILES.deskAppImage, FILES.deskDeb, FILES.deskRpm, FILES.deskMacUpdate);
const INSTALLER = platforms(FILES.installerWindows, FILES.installerAppImage, FILES.installerDeb, FILES.installerRpm, FILES.installerMacUpdate);
const RUNTIME = platforms(FILES.runtimeWindows, FILES.runtimeAppImage, FILES.runtimeDeb, FILES.runtimeRpm, FILES.runtimeMacUpdate);

export interface Versions {
  leaf: string;
  desk: string;
}

/** Every place that says a version, by what it's for. */
function said(): Record<keyof Versions, Record<string, string | undefined>> {
  const cargo = (name: string) => new RegExp(`name = "${name}"\\nversion = "([^"]+)"`);
  return {
    leaf: {
      'app.json': JSON.parse(read('app.json')).expo.version,
      'package.json': JSON.parse(read('package.json')).version,
      'src/consts/changelog.ts': CHANGELOG[0]?.version,
    },
    desk: {
      'desktop/package.json': JSON.parse(read('desktop/package.json')).version,
      'desktop/src-tauri/tauri.conf.json': JSON.parse(read('desktop/src-tauri/tauri.conf.json')).version,
      'desktop/src-tauri/Cargo.toml': cargo('leafdesk').exec(read('desktop/src-tauri/Cargo.toml'))?.[1],
      'desktop/ui/changelog.ts': DESK_CHANGELOG[0]?.version,
      'desktop/Cargo.lock': cargo('leafdesk').exec(read('desktop/Cargo.lock'))?.[1],
    },
  };
}

function agreed(places: Record<string, string | undefined>): string {
  const versions = new Set(Object.values(places));
  if (versions.size !== 1 || versions.has(undefined)) throw new Error(`These should all be the same version:\n${Object.entries(places).map(([path, version]) => `  ${path}: ${version}`).join('\n')}`);
  return [...versions][0]!;
}

/** Throws when the places that say a version don't agree. */
export function versions(): Versions {
  const { leaf, desk } = said();
  return { leaf: agreed(leaf), desk: agreed(desk) };
}

/** The Leaf releases that have LeafDesk in them too, as the two go together, and which LeafDesk. */
export const TOGETHER: Record<string, string> = { 'v2.0.0': '0.3.0', 'v2.1.0': '0.4.0' };

const PREFIX: Record<App, string> = { leaf: 'v', desk: 'leafdesk-v' };
const NAMES: Record<App, string> = { leaf: 'Leaf', desk: 'LeafDesk' };

/** The release a version is in. */
export const tagOf = (app: App, version: string): string => (app === 'desk' && Object.keys(TOGETHER).find((tag) => TOGETHER[tag] === version)) || `${PREFIX[app]}${version}`;

/** The apps a release has, by its tag and whose tag it is. */
const appsIn = (app: App, tag: string): App[] => (app === 'leaf' && TOGETHER[tag] ? ['leaf', 'desk'] : [app]);

/** Every file that's built for a release. */
export const filesIn = (app: App, tag: string): string[] => [...new Set(appsIn(app, tag).flatMap((one) => IN[one]))];

/** Which app a tag is for. Throws when it isn't the version that's here. */
export function checkTag(tag: string, now: Versions): App {
  const app = (Object.keys(PREFIX) as App[]).find((app) => new RegExp(`^${PREFIX[app]}\\d`).test(tag));
  if (!app) throw new Error(`${tag} isn't a release's tag: v${now.leaf} is Leaf's, and leafdesk-v${now.desk} is LeafDesk's`);
  if (tag !== `${PREFIX[app]}${now[app]}`) throw new Error(`The tag is ${tag}, but this is ${NAMES[app]} ${now[app]}, whose tag is ${PREFIX[app]}${now[app]}`);
  if (app === 'desk' && tagOf(app, now.desk) !== tag) throw new Error(`LeafDesk ${now.desk} comes with Leaf, so its tag is ${tagOf(app, now.desk)}`);
  if (app === 'leaf' && TOGETHER[tag] && TOGETHER[tag] !== now.desk) throw new Error(`${tag} comes with LeafDesk ${TOGETHER[tag]}, but this is LeafDesk ${now.desk}`);
  return app;
}

const HEADINGS: Record<ChangeKind, string> = { new: 'New', improved: 'Better', fixed: 'Fixed', removed: 'Gone' };

const changesIn = (release: Release): string =>
  (Object.keys(HEADINGS) as ChangeKind[]).flatMap((kind) => {
    const changes = release.changes.filter((change) => change.kind === kind);
    return changes.length ? [`### ${HEADINGS[kind]}\n\n${changes.map(({ text }) => `- ${text}`).join('\n')}`] : [];
  }).join('\n\n');

const WHICH: Record<App, string> = {
  leaf: `| | |
|---|---|
| **On your phone** | \`${FILES.installerAndroid}\`, which puts Leaf on for you |
| **From Windows** | \`${FILES.installerWindows}\` |
| **From Linux** | \`${FILES.installerDeb}\` for Debian and Ubuntu, \`${FILES.installerRpm}\` for Fedora, or \`${FILES.installerAppImage}\` |
| **From a Mac** | \`${FILES.installerMac}\` |
| **By hand** | \`${FILES.leaf}\`, which most phones block |

Making cards? Leaf Runtime tries them on your computer: \`${FILES.runtimeWindows}\`, \`${FILES.runtimeMac}\`, \`${FILES.runtimeDeb}\`, \`${FILES.runtimeRpm}\` or \`${FILES.runtimeAppImage}\`.`,
  desk: `| | |
|---|---|
| **Windows** | \`${FILES.deskWindows}\` |
| **Linux** | \`${FILES.deskDeb}\` for Debian and Ubuntu, \`${FILES.deskRpm}\` for Fedora, or \`${FILES.deskAppImage}\` |
| **Mac** | \`${FILES.deskMac}\` |`,
};

/** What's written on an app's release, from its changelog, with a link to the other app that goes with it, or what's new in that too. */
export function notes(app: App, release: Release, now: Versions): string {
  const other = app === 'leaf' ? 'desk' : 'leaf';
  const tag = tagOf(app, release.version);
  const about = (one: App, said: Release) => `${WHICH[one]}\n\n${changesIn(said)}\n`;
  if (appsIn(app, tag).length > 1) return `## Leaf ${release.version}\n\n${about('leaf', release)}\n## LeafDesk ${now.desk}\n\n${about('desk', DESK_CHANGELOG[0])}`;
  return `Goes with [${NAMES[other]} ${now[other]}](${REPO}/releases/tag/${tagOf(other, now[other])}).

${about(app, release)}`;
}

/** The base64 lines of a minisign file, which Tauri puts in base64 again. */
const minisign = (packed: string) => Buffer.from(packed.trim(), 'base64').toString('utf8').trim().split('\n');

/** The start of an Ed25519 public key, as Node wants one. */
const ED25519 = Buffer.from('302a300506032b6570032100', 'hex');

/** Whether `bytes` were signed with the key LeafDesk trusts, as its updater will ask on every computer. */
export function isSigned(bytes: Uint8Array, signature: string, pubkey: string): boolean {
  const key = Buffer.from(minisign(pubkey)[1] ?? '', 'base64');
  const [, line, comment, whole] = minisign(signature);
  const signed = Buffer.from(line ?? '', 'base64');
  if (key.length !== 42 || signed.length !== 74 || !comment?.startsWith('trusted comment: ')) return false;
  // "ED": what's signed is a hash. The older kind isn't made any more. Then which key it was.
  if (signed.toString('latin1', 0, 2) !== 'ED' || !signed.subarray(2, 10).equals(key.subarray(2, 10))) return false;
  const publicKey = createPublicKey({ key: Buffer.concat([ED25519, key.subarray(10)]), format: 'der', type: 'spki' });
  const mine = signed.subarray(10);
  return (
    verify(null, createHash('blake2b512').update(bytes).digest(), publicKey, mine) &&
    verify(null, Buffer.concat([mine, Buffer.from(comment.slice('trusted comment: '.length))]), publicKey, Buffer.from(whole ?? '', 'base64'))
  );
}

export const updaterKey = (): string => JSON.parse(read('desktop/src-tauri/tauri.conf.json')).plugins.updater.pubkey;

/** What the build noted about the APK, beside it. */
export const ABOUT_LEAF = 'Leaf.apk.json';

/** What Tauri's updater reads. */
export interface Manifest {
  version: string;
  pub_date: string;
  /** What it was made from (reuse.ts). Tauri's updater leaves it be. */
  inputs?: string;
  platforms: Record<string, { url: string; signature: string }>;
}
/** Every LeafDesk looks for this one on the latest release, which is always a Leaf. So the newest is on there too, leading to LeafDesk's own release. */
export const ABOUT_DESK = 'leafdesk.json';
export const ABOUT_INSTALLER = 'leaf-installer.json';
export const ABOUT_RUNTIME = 'leaf-runtime.json';

/** The release a manifest's files are in. */
export const tagIn = ({ platforms }: Manifest): string => {
  const tags = new Set(Object.values(platforms).map(({ url }) => (url.startsWith(`${REPO}/releases/download/`) ? url.slice(REPO.length).split('/')[3] : '')));
  const [tag] = tags;
  if (tags.size !== 1 || !tag) throw new Error('Its files should all be in one release of this repo');
  return tag;
};

/** What Leaf (src/updates/release.ts) and Leaf Installer (leaf.rs) read, and what each desktop app's updater does. Throws when anything's missing or signed with another key. */
export function manifests(app: App, folder: string, tag: string, now: Versions, pubkey = updaterKey(), date = new Date(), built: Partial<Record<string, { inputs?: string; version?: string }>> = {}): Record<string, Manifest | Record<string, unknown>> {
  const at = (name: string) => join(folder, name);
  const url = (name: string) => `${REPO}/releases/download/${tag}/${name}`;
  for (const name of filesIn(app, tag)) if (!existsSync(at(name))) throw new Error(`${name} is missing`);

  const signature = (name: string) => {
    const sig = `${at(name)}.sig`;
    if (!existsSync(sig)) throw new Error(`${name} has no signature`);
    const said = readFileSync(sig, 'utf8').trim();
    if (!isSigned(readFileSync(at(name)), said, pubkey)) throw new Error(`${name} isn't signed with the key in tauri.conf.json, so it would be turned down`);
    return said;
  };
  // One that was copied from an earlier release still says that version, or it would offer itself this one for ever.
  const update = (about: string, version: string, files: Record<string, string>): Manifest => ({
    version: built[about]?.version ?? version,
    pub_date: date.toISOString(),
    inputs: built[about]?.inputs,
    platforms: Object.fromEntries(Object.entries(files).map(([platform, name]) => [platform, { url: url(name), signature: signature(name) }])),
  });
  const desk = appsIn(app, tag).includes('desk') ? { [ABOUT_DESK]: update(ABOUT_DESK, now.desk, DESK) } : {};
  if (app === 'desk') return desk;

  const { minAndroid } = JSON.parse(readFileSync(at(ABOUT_LEAF), 'utf8'));
  if (!Number.isInteger(minAndroid)) throw new Error(`${ABOUT_LEAF} doesn't say which Android it needs`);
  return {
    'leaf.json': { version: now.leaf, minAndroid, size: statSync(at(FILES.leaf)).size, url: url(FILES.leaf), signature: signature(FILES.leaf) },
    // Its version is Leaf's.
    [ABOUT_INSTALLER]: update(ABOUT_INSTALLER, now.leaf, INSTALLER),
    [ABOUT_RUNTIME]: update(ABOUT_RUNTIME, now.leaf, RUNTIME),
    ...desk,
  };
}

export const sums = (folder: string, names: string[]): string => names.map((name) => `${createHash('sha256').update(readFileSync(join(folder, name))).digest('hex')}  ${name}\n`).join('');
