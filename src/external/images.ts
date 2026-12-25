import { useEffect, useState } from 'react';

import { download } from '@/external/pictureFile';

/**
 * Pictures in external cards. A server's are fetched by Leaf itself and then shown from a file: the image loader would follow a redirect to
 * another server, and has no limit on size. An app's are copied, so only its own are ever opened.
 */
const KEEP_MS = 60 * 60_000;
const MAX_KEPT = 100;
/** One that didn't come is tried again after each of these, while it can be seen: a moment without a network shouldn't leave a gap. */
const TRY_AGAIN_MS = [10_000, 60_000, 5 * 60_000];

interface Kept {
  at: number;
  file: Promise<string | null>;
  /** How many times in a row it hasn't come. */
  failed: number;
  /** When it may be tried again; null: it's here, or on its way. */
  againAt: number | null;
}
const kept = new Map<string, Kept>();

/** Shared by everywhere a picture is shown, so it's only fetched, and tried again, once. */
export function load(server: string, src: string): Kept {
  const key = `${server}\n${src}`;
  const known = kept.get(key);
  const now = Date.now();
  const fresh = known && now - known.at < KEEP_MS;
  if (fresh && (known.againAt === null || now < known.againAt)) return known;
  const entry: Kept = { at: now, file: download(server, src), failed: fresh ? known.failed : 0, againAt: null };
  entry.file = entry.file.then((uri) => {
    if (uri === null) {
      // After the last of them it waits out the hour.
      entry.againAt = Date.now() + (TRY_AGAIN_MS[entry.failed] ?? KEEP_MS);
      entry.failed += 1;
    }
    return uri;
  });
  kept.delete(key);
  kept.set(key, entry);
  if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string);
  return entry;
}

/** The picture's file: undefined while the first is on its way, null when it can't be had. */
export function useRemoteImage(server: string, src: string, on: boolean): string | null | undefined {
  const [got, setGot] = useState<{ src: string; uri: string | null }>();
  useEffect(() => {
    if (!on) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const get = async () => {
      const entry = load(server, src);
      const uri = await entry.file;
      if (gone) return;
      setGot({ src, uri });
      if (entry.againAt !== null) timer = setTimeout(get, Math.max(0, entry.againAt - Date.now()));
    };
    void get();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [server, src, on]);
  // A new picture takes over from the old one once it's here, with no gap between them.
  return got && (got.src === src || got.uri) ? got.uri : undefined;
}
