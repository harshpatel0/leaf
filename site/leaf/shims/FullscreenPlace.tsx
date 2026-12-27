import type { ReactNode } from 'react';

import { Portal } from '../../../desktop/shims/Portal';

/** A full screen card has the whole phone. */
export function FullscreenPlace({ children }: { visible: boolean; onBack: () => void; children: ReactNode }) {
  return <Portal>{children}</Portal>;
}
