import { useBackgroundStore } from '@/data/backgroundStore';
import { useUiStore } from '@/data/uiStore';
import type { DeskLook } from '@/desk/format';

import type { WindowFeature } from '../link/feature';

let latest: DeskLook | null = null;

function wear(next: DeskLook) {
  latest = next;
  const { seed, ...ui } = next;
  useUiStore.setState(ui);
  useBackgroundStore.setState({ seed });
}

/** Leaf's theme, accent and font. */
export const look: WindowFeature = {
  name: 'look',
  hear: { hello: (message) => wear(message.look) },
  keep: () => latest,
  restore: (kept) => {
    if (kept) wear(kept as DeskLook);
  },
};
