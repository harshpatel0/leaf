import { useEffect, useState } from 'react';

import { getAppShortcuts, type NativeShortcut } from '@/native/shortcuts';

/** Shortcuts registered by `packageName`, via the shortcuts native module (and its cache). */
export function useAppShortcuts(packageName: string | null): NativeShortcut[] {
  const [shortcuts, setShortcuts] = useState<NativeShortcut[]>([]);

  useEffect(() => {
    if (!packageName) {
      // Functional, so a tile with no shortcuts doesn't re-render for a fresh empty array.
      setShortcuts((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    let cancelled = false;
    getAppShortcuts(packageName).then((result) => {
      if (!cancelled) setShortcuts(result);
    });

    return () => {
      cancelled = true;
    };
  }, [packageName]);

  return shortcuts;
}
