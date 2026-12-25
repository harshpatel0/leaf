import { useBackgroundStore } from '@/data/backgroundStore';
import { useUiStore } from '@/data/uiStore';
import type { DeskFeature } from '@/desk/feature';
import type { DeskLook } from '@/desk/format';

function now(): DeskLook {
  const { theme, accent, accentTone, surfaceStyle, fontFamily } = useUiStore.getState();
  return { theme, accent, accentTone, surfaceStyle, fontFamily, seed: useBackgroundStore.getState().seed ?? null };
}

/** The first message: what the computer may do, and Leaf's look, so LeafDesk's is the same. */
export const look: DeskFeature = {
  watch: (changed) => {
    let last = JSON.stringify(now());
    // These stores hold much else, which changes often.
    const check = () => {
      const next = JSON.stringify(now());
      if (next !== last) changed();
      last = next;
    };
    const stops = [useUiStore.subscribe(check), useBackgroundStore.subscribe(check)];
    return () => stops.forEach((stop) => stop());
  },
  join: (send, may) => {
    let told = '';
    return () => {
      const hello = { t: 'hello', may: may(), look: now() } as const;
      const json = JSON.stringify(hello);
      if (json !== told && send(hello)) told = json;
    };
  },
};
