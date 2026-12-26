import { useEffect } from 'react';
import { create } from 'zustand';

import { ReleaseList } from '@/components/ReleaseList';
import { Sheet } from '@/ui/Sheet';

import { version } from '../package.json';

import { DESK_CHANGELOG } from './changelog';
import { isShut, useGuard } from './link/guard';
import { useLink } from './link/link';
import { usePrefs } from './link/prefs';

export const VERSION: string = version;

const useOpen = create<{ open: boolean }>()(() => ({ open: false }));

export const openWhatsNew = (): void => useOpen.setState({ open: true });

/** What changed in LeafDesk: from its settings, and by itself once after an update. */
export function WhatsNew() {
  const { open } = useOpen();
  const locked = useGuard((guard) => isShut('app', guard));
  const running = useLink((link) => link.begun?.state === 'ready');
  useEffect(() => {
    const { seenVersion, toured } = usePrefs.getState();
    if (!running || locked || seenVersion === VERSION) return;
    usePrefs.setState({ seenVersion: VERSION });
    // Someone new has the tour instead.
    if (toured) openWhatsNew();
  }, [running, locked]);
  return (
    <Sheet visible={open && !locked} onClose={() => useOpen.setState({ open: false })} title="What’s new in LeafDesk">
      <ReleaseList releases={DESK_CHANGELOG} current={VERSION} />
    </Sheet>
  );
}
