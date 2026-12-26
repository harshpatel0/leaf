import type { DeskFileRef } from '@/desk/format';

import { ask } from './link';

/** Pictures of photos, videos and files that the phone has sent, and those on their way. In memory only. */
const stills = new Map<string, Promise<string>>();
const MOST = 600;
const AT_ONCE = 4;
/** Anything larger is one you've opened, which shouldn't wait for a page of small ones. */
const THUMB = 320;
/** Of a picture's file at a time, which is the most the phone gives. */
const PART = 1024 * 1024;
/** A file bigger than this is made smaller by the phone, or it's more than a window can show. */
const BIGGEST = 40 * PART;
/** As large as the phone makes one it can't send as it is. */
const LARGEST = 4096;

/** The last few opened, whole. */
const wholes = new Map<string, string>();
const KEPT_WHOLE = 8;
const letGo = (uri: string) => uri.startsWith('blob:') && URL.revokeObjectURL(uri);

const waiting: (() => void)[] = [];
let going = 0;

/** `first`: ahead of the rest that wait. */
async function turn<T>(work: () => Promise<T>, first: boolean): Promise<T> {
  if (going >= AT_ONCE) await new Promise<void>((go) => (first ? waiting.unshift(go) : waiting.push(go)));
  else going++;
  try {
    return await work();
  } finally {
    // Its place goes straight to the next in line.
    const next = waiting.shift();
    if (next) next();
    else going--;
  }
}

export function forgetStills(): void {
  stills.clear();
  for (const uri of wholes.values()) letGo(uri);
  wholes.clear();
}

export const nameOfRef = (what: DeskFileRef): string => ('photo' in what ? `photo ${what.photo}` : `file ${what.path}`);

/** A picture of one, no larger than `size` each way, to show. */
export function still(what: DeskFileRef, size: number): Promise<string> {
  const key = `${nameOfRef(what)} ${size}`;
  const had = stills.get(key);
  if (had) return had;
  const made = turn(() => ask('picture', { ...what, size }), size > THUMB).then((jpeg) => `data:image/jpeg;base64,${jpeg}`);
  stills.set(key, made);
  for (const old of stills.keys()) {
    if (stills.size <= MOST) break;
    stills.delete(old);
  }
  // Worth another try next time.
  made.catch(() => stills.delete(key));
  return made;
}

/** Has the browser read all of it, so it can take the place of a smaller one in one go. Fails if it isn't something it can show. */
async function readable(uri: string): Promise<string> {
  const image = new Image();
  image.src = uri;
  try {
    await image.decode();
    return uri;
  } catch (e) {
    letGo(uri);
    throw e;
  }
}

/** The file itself, a part at a time. */
async function asItIs(what: DeskFileRef, wanted: () => boolean, onShare: (share: number) => void): Promise<string> {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let had = 0;
  for (;;) {
    const { type, size, data } = await ask('part', { ...what, from: had, length: PART, still: true });
    if (!wanted()) throw new Error('No longer wanted');
    const part = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
    if (size > BIGGEST || part.length === 0) throw new Error('Too big');
    parts.push(part);
    had += part.length;
    onShare(had / size);
    if (had >= size) return readable(URL.createObjectURL(new Blob(parts, { type })));
  }
}

/**
 * A picture in full, as it is on the phone. One this computer can't show, or that's huge, comes as a large copy instead. `wanted` stops it
 * part-way when you've gone on to another.
 */
export async function whole(what: DeskFileRef, wanted: () => boolean, onShare: (share: number) => void): Promise<string> {
  const key = nameOfRef(what);
  const had = wholes.get(key);
  if (had) return had;
  const made = await asItIs(what, wanted, onShare).catch(async (e: unknown) => {
    if (!wanted()) throw e;
    return readable(`data:image/jpeg;base64,${await ask('picture', { ...what, size: LARGEST })}`);
  });
  if (!wanted()) {
    letGo(made);
    throw new Error('No longer wanted');
  }
  wholes.set(key, made);
  for (const [old, uri] of wholes) {
    if (wholes.size <= KEPT_WHOLE) break;
    wholes.delete(old);
    letGo(uri);
  }
  return made;
}
