import { useEffect, useState } from 'react';

import { generateLineArtForPackage } from '@/native/lineart';

/** In-memory cache - line-art generation is a Sobel pass over a bitmap, worth not repeating per render. */
const lineArtCache = new Map<string, string | null>();

/** Base64 line-art PNG for `packageName`'s icon, or null once resolved with no result. */
export function useLineArtIcon(packageName: string | null): string | null {
  const [icon, setIcon] = useState<string | null>(packageName ? lineArtCache.get(packageName) ?? null : null);

  useEffect(() => {
    if (!packageName) {
      setIcon(null);
      return;
    }

    const cached = lineArtCache.get(packageName);
    if (cached !== undefined) {
      setIcon(cached);
      return;
    }

    // Recycled for another app: its icon must not stay up while this one is drawn.
    setIcon(null);
    let cancelled = false;
    generateLineArtForPackage(packageName).then((result) => {
      lineArtCache.set(packageName, result);
      if (!cancelled) setIcon(result);
    });

    return () => {
      cancelled = true;
    };
  }, [packageName]);

  return icon;
}
