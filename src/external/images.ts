import { useEffect, useState } from 'react';

import { download } from '@/external/pictureFile';

/**
 * Pictures in external cards. A server's are fetched by Leaf itself and then shown from a file: the image loader would follow a redirect to
 * another server, and has no limit on size. An app's are copied, so only its own are ever opened.
 */
const KEEP_MS = 60 * 60_000;
const MAX_KEPT = 100;
const kept = new Map<string, { at: number; file: Promise<string | null> }>();
function load(server: string, src: string): Promise<string | null> {
  const key = `${server}\n${src}`;
  const known = kept.get(key);
  if (known && Date.now() - known.at < KEEP_MS) return known.file;
  const entry = { at: Date.now(), file: download(server, src) };
  kept.delete(key);
  kept.set(key, entry);
  if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string);
  return entry.file;
}

/** The picture's file: undefined while the first is on its way, null when it can't be had. */
export function useRemoteImage(server: string, src: string, on: boolean): string | null | undefined {
  const [got, setGot] = useState<{ src: string; uri: string | null }>();
  useEffect(() => {
    if (!on) return;
    let gone = false;
    void load(server, src).then((uri) => {
      if (!gone) setGot({ src, uri });
    });
    return () => {
      gone = true;
    };
  }, [server, src, on]);
  // A new picture takes over from the old one once it's here, with no gap between them.
  return got && (got.src === src || got.uri) ? got.uri : undefined;
}
