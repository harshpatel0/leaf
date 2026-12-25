import type { ReactNode } from 'react';

import { Portal } from '@/ui/Portal';

/**
 * Where a full screen card goes: over all of Leaf. LeafDesk has its own (desktop/shims/FullscreenPlace.tsx), which uses the rest of these.
 * `onBack`: back within the card, or out of it.
 */
export function FullscreenPlace({ children }: { visible: boolean; onBack: () => void; children: ReactNode }) {
  // Portal, not Modal: same window, so the keyboard and blur target reach it.
  return <Portal>{children}</Portal>;
}
