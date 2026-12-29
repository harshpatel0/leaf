/** What happens once a release is out (.github/workflows/published.yml). Leaf's are the latest ones, and lead to the newest LeafDesk. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { isNewer } from '../../src/updates/release';

import { ABOUT_DESK, ABOUT_INSTALLER, ABOUT_RUNTIME, FILES, isSigned, type Manifest, tagIn, TOGETHER, updaterKey } from './release';

/** A release that's out, and what's on it. */
export interface Out {
  tag: string;
  files: string[];
}

const LEAF = /^v(\d+\.\d+\.\d+)$/;
const DESK = /^leafdesk-v(\d+\.\d+\.\d+)$/;

const newestOf = (all: Out[], kind: RegExp): Out | undefined =>
  all.filter(({ tag }) => kind.test(tag)).reduce<Out | undefined>((best, one) => (!best || isNewer(kind.exec(one.tag)![1], kind.exec(best.tag)![1]) ? one : best), undefined);

/** The newest Leaf, and the release that says where the newest LeafDesk is: its own, or the Leaf it came with. */
export function newest(all: Out[]): { leaf: string; desk: string } {
  const leaf = newestOf(all, LEAF);
  if (!leaf) throw new Error('No Leaf is out');
  // By LeafDesk's own version, whether it's on a release of its own or came with a Leaf.
  const version = ({ tag, files }: Out) => DESK.exec(tag)?.[1] ?? (files.includes(FILES.deskWindows) ? TOGETHER[tag] : undefined);
  const desk = all.filter(version).reduce<Out | undefined>((best, one) => (!best || isNewer(version(one)!, version(best)!) ? one : best), undefined);
  if (!desk?.files.includes(ABOUT_DESK)) throw new Error(`${desk?.tag ?? 'No release'} has no ${ABOUT_DESK}`);
  return { leaf: leaf.tag, desk: desk.tag };
}

function gh(...args: string[]): string {
  const { exitCode, stdout, stderr } = Bun.spawnSync(['gh', ...args]);
  if (exitCode !== 0) throw new Error(`gh ${args.slice(0, 2).join(' ')}: ${stderr}`);
  return stdout.toString();
}

function find(): { leaf: string; desk: string } {
  const lines = gh('api', '--paginate', 'repos/{owner}/{repo}/releases?per_page=100', '--jq', '.[] | select((.draft or .prerelease) | not) | {tag: .tag_name, files: [.assets[].name]}');
  return newest(lines.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line) as Out));
}

const get = (tag: string, folder: string, ...names: string[]) => gh('release', 'download', tag, '--dir', folder, '--clobber', ...names.flatMap((name) => ['--pattern', name]));
const read = (folder: string, name: string): Manifest => JSON.parse(readFileSync(join(folder, name), 'utf8'));

async function inFolder(work: (folder: string) => void | Promise<void>): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), 'leaf-published-'));
  try {
    await work(folder);
  } finally {
    rmSync(folder, { recursive: true });
  }
}

/** GitHub may have made a LeafDesk the latest, where Leaf would find nothing. And whichever came out, the latest Leaf says which LeafDesk is newest. */
export async function settle(): Promise<void> {
  const { leaf, desk } = find();
  gh('release', 'edit', leaf, '--latest');
  console.log(`The latest is ${leaf}`);
  if (leaf === desk) return;
  await inFolder((folder) => {
    get(desk, folder, ABOUT_DESK);
    const about = read(folder, ABOUT_DESK);
    if (tagIn(about) !== desk) throw new Error(`${ABOUT_DESK} on ${desk} leads to ${tagIn(about)}`);
    gh('release', 'upload', leaf, join(folder, ABOUT_DESK), '--clobber');
    console.log(`It leads to LeafDesk ${about.version}, on ${desk}`);
  });
}

/** Only ones signed when they were built: the repos vouch for whatever is in them. */
export async function packages(to: string): Promise<void> {
  const { leaf, desk } = find();
  mkdirSync(to, { recursive: true });
  await inFolder((folder) => {
    const kinds = [
      { tag: desk, about: ABOUT_DESK, deb: FILES.deskDeb, rpm: FILES.deskRpm },
      { tag: leaf, about: ABOUT_INSTALLER, deb: FILES.installerDeb, rpm: FILES.installerRpm },
    ];
    // A Leaf from before Leaf Runtime has none of it.
    const onLeaf = gh('release', 'view', leaf, '--json', 'assets', '--jq', '.assets[].name').split('\n');
    if (onLeaf.includes(ABOUT_RUNTIME)) kinds.push({ tag: leaf, about: ABOUT_RUNTIME, deb: FILES.runtimeDeb, rpm: FILES.runtimeRpm });
    for (const { tag, about, deb, rpm } of kinds) {
      get(tag, folder, about, deb, rpm);
      const { version, platforms } = read(folder, about);
      for (const [platform, name] of [['linux-x86_64-deb', deb], ['linux-x86_64-rpm', rpm]]) {
        const bytes = readFileSync(join(folder, name));
        if (!isSigned(bytes, platforms[platform]?.signature ?? '', updaterKey())) throw new Error(`${name} on ${tag} isn't the one that was signed`);
        writeFileSync(join(to, name), bytes);
      }
      console.log(`${deb} and ${rpm}: ${version}, from ${tag}`);
    }
  });
}
