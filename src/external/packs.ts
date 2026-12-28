import { Directory, File, Paths } from 'expo-file-system';

import { LIMITS } from '@/external/format';
import {
  CODE_FILE,
  answerFromCode,
  fileFor,
  isText,
  PACK_LIMITS,
  readPack,
  singleCardFiles,
  unfenced,
  wrapperOf,
  type Pack,
  type PackHost,
} from '@/external/packFormat';
import { AskError, type LeafRequest, type Route } from '@/external/question';
import { thisPhone, useRemoteStore, type CardServer } from '@/external/store';
import { canRunPackCode, runPackScript, unzipPack } from '@/native/cardPacks';
import { newId } from '@/utils/newId';

/**
 * Card packs on this phone: adding, removing, and answering for them. Their files are in Leaf's own storage, so they aren't in
 * backups. What they're made of and what's checked is in packFormat.ts.
 */

const HOME = 'card-packs';
const home = () => new Directory(Paths.document, HOME);
const folderOf = (folder: string) => new Directory(Paths.document, HOME, folder);
const fileIn = (folder: string, name: string) => new File(Paths.document, HOME, folder, ...name.split('/'));

/** A pack that's been read and checked, and isn't added yet. */
export interface Staged extends Pack {
  folder: string;
  /** What its text files say, for whoever checks it. */
  files: Record<string, string>;
}

export function discardPack(folder: string): void {
  const dir = folderOf(folder);
  if (dir.exists) dir.delete();
}

/** What the native side throws has its own wrapping around the reason. */
const reason = (e: unknown, otherwise: string): string => (e instanceof Error ? e.message.replace(/^[\s\S]*?Caused by: (\S+Exception: )?/, '') : otherwise);

/** Folders no pack has: left by Leaf being closed partway through adding one. */
export function tidyPacks(): void {
  const dir = home();
  if (!dir.exists) return;
  const kept = new Set(useRemoteStore.getState().servers.map((server) => server.pack?.folder));
  for (const entry of dir.list()) if (entry instanceof Directory && !kept.has(entry.name)) entry.delete();
}

async function stage(fill: (folder: string) => Promise<{ names: string[]; files: Record<string, string> }>): Promise<Staged> {
  const folder = newId();
  folderOf(folder).create({ intermediates: true });
  try {
    const { names, files } = await fill(folder);
    return { folder, files, ...readPack(names, files) };
  } catch (e) {
    discardPack(folder);
    throw new AskError(reason(e, 'That couldn’t be read.'));
  }
}

/** A pack that's one card, from its XML. */
export function stageText(xml: string): Promise<Staged> {
  return stage(async (folder) => {
    const files = singleCardFiles(unfenced(xml));
    for (const [name, text] of Object.entries(files)) fileIn(folder, name).write(text);
    return { names: Object.keys(files), files };
  });
}

/** A file you picked: a zip, or one card's XML. */
export async function stageFile(file: File): Promise<Staged> {
  if (file.size > PACK_LIMITS.bytes) throw new AskError('That file is too big for a card pack.');
  const start = await file.bytes();
  // Every zip starts "PK".
  if (start[0] !== 0x50 || start[1] !== 0x4b) return stageText(await file.text());
  return stage(async (folder) => {
    const unpacked = await unzipPack(file.uri, folderOf(folder).uri, PACK_LIMITS.files, PACK_LIMITS.bytes);
    const wrapper = wrapperOf(unpacked);
    const names = unpacked.map((name) => name.slice(wrapper.length));
    const files: Record<string, string> = {};
    for (let i = 0; i < names.length; i++) {
      const from = fileIn(folder, unpacked[i]);
      if (wrapper) {
        const to = fileIn(folder, names[i]);
        to.parentDirectory.create({ intermediates: true, idempotent: true });
        await from.move(to);
      }
      const now = fileIn(folder, names[i]);
      if (isText(names[i])) files[names[i]] = await now.text();
    }
    return { names, files };
  });
}

/** Every text file of a pack that's been added, for checking it again. */
export async function packFiles(folder: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  const read = async (dir: Directory, under: string): Promise<void> => {
    for (const entry of dir.list()) {
      if (entry instanceof Directory) await read(entry, `${under}${entry.name}/`);
      else if (isText(entry.name)) files[`${under}${entry.name}`] = await entry.text();
    }
  };
  if (folderOf(folder).exists) await read(folderOf(folder), '');
  return files;
}

/** The source behind a `pack://` address, only if it was added on this phone and its files are still here. */
function packAt(source: string): NonNullable<CardServer['pack']> {
  const pack = useRemoteStore.getState().servers.find((server) => server.url === source)?.pack;
  if (!pack || pack.phone !== thisPhone() || !folderOf(pack.folder).exists) throw new AskError('This pack isn’t on this phone. Add it again in Settings → Cards & data → Card packs.');
  return pack;
}

/** How a pack's sites are fetched from: carry.ts's, within its limits and in the Connection log. */
export type FetchSite = PackHost['fetchSite'];

async function runCode(pack: NonNullable<CardServer['pack']>, path: string, request: LeafRequest, fetchSite: FetchSite): Promise<string> {
  if (!canRunPackCode()) throw new AskError('This phone can’t run a pack’s code. It needs Android 8 and an up to date Android System WebView.');
  const code = await fileIn(pack.folder, CODE_FILE).text();
  const run = (script: string) => runPackScript(script, LIMITS.answerBytes);
  try {
    return await answerFromCode(code, path, request, pack, { run, fetchSite });
  } catch (e) {
    throw new AskError(reason(e, 'Its code couldn’t be run.'));
  }
}

/** Asks a pack one thing: its code first, if it has some you've allowed, and then its files. */
export async function askPack(source: string, route: Route | null, request: LeafRequest, fetchSite: FetchSite): Promise<string> {
  const pack = packAt(source);
  const path = route?.filter(Boolean).join('/') ?? '';
  if (path && pack.code && pack.allowed) {
    const answer = await runCode(pack, path, request, fetchSite);
    if (answer) return answer;
  }
  const name = fileFor(path, request as { ask: string; page?: string });
  // Looked up by the name's parts, so "..", which a page's name could hold, is turned away here.
  const file = name && !name.split('/').some((part) => part === '' || part.startsWith('.')) ? fileIn(pack.folder, name) : null;
  if (file?.exists) return file.text();
  if (pack.code && !pack.allowed) throw new AskError('This pack’s code is switched off. You can allow it in Settings → Cards & data → Card packs.');
  throw new AskError('The pack has nothing for this.');
}

/** One of a pack's own pictures. Null when it hasn't got it. */
export function packPicture(source: string, src: string): string | null {
  const parts = src.replace(/^\/+/, '').split('/');
  if (parts.some((part) => part === '' || part.startsWith('.') || /[\\:?#%]/.test(part)) || !/\.(png|jpe?g|webp|gif)$/i.test(src)) return null;
  const file = fileIn(packAt(source).folder, parts.join('/'));
  return file.exists && file.size <= LIMITS.imageBytes ? file.uri : null;
}
