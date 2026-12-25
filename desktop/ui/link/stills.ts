import type { DeskFileRef } from '@/desk/format';

import { ask } from './link';

/** Pictures of photos, videos and files that the phone has sent, and those on their way. In memory only. */
const stills = new Map<string, Promise<string>>();
const MOST = 600;
const AT_ONCE = 4;
const waiting: (() => void)[] = [];
let going = 0;

async function turn<T>(work: () => Promise<T>): Promise<T> {
  if (going >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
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

export const forgetStills = (): void => stills.clear();

export const nameOfRef = (what: DeskFileRef): string => ('photo' in what ? `photo ${what.photo}` : `file ${what.path}`);

/** A picture of one, no larger than `size` each way, to show. */
export function still(what: DeskFileRef, size: number): Promise<string> {
  const key = `${nameOfRef(what)} ${size}`;
  const had = stills.get(key);
  if (had) return had;
  const made = turn(() => ask('picture', { ...what, size })).then((jpeg) => `data:image/jpeg;base64,${jpeg}`);
  stills.set(key, made);
  for (const old of stills.keys()) {
    if (stills.size <= MOST) break;
    stills.delete(old);
  }
  // Worth another try next time.
  made.catch(() => stills.delete(key));
  return made;
}
