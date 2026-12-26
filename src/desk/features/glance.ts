import { useUiStore } from '@/data/uiStore';
import { answering, type DeskFeature } from '@/desk/feature';
import type { DeskGlance } from '@/desk/format';
import { newScreenshot, onScreenshot } from '@/native/desk';
import { dismissGlance } from '@/glance/dismissed';

import { forDesk, glanceNow } from './readGlance';

/** How long a screenshot is worth offering. */
const FRESH_MS = 10 * 60_000;
/** The last one you said no to. */
let refused: string | null = null;
/** How many have been taken while a computer was there. */
let taken = 0;

/** A screenshot you've just taken, for a computer that may have photos. */
async function screenshot(dismiss: string | undefined, mayEdit: boolean): Promise<DeskGlance[]> {
  const shot = await newScreenshot(Date.now() - FRESH_MS).catch(() => null);
  if (!shot) return [];
  const id = `desk:shot:${shot.id}`;
  if (mayEdit && dismiss === id) refused = id;
  return refused === id ? [] : [{ id, source: 'desk', title: 'New screenshot', text: 'Ready to copy', card: null, photo: shot.id }];
}

/** At a Glance. Read when a computer asks and never by itself, as nobody may be looking. A new screenshot is only said to be there. */
export const glance: DeskFeature = {
  watch: (changed) => {
    let stop: (() => void) | null = null;
    const heard = () => {
      taken++;
      changed();
    };
    // Android wakes Leaf for every photo that's saved, so not without a reason.
    const arrange = () => {
      const wanted = useUiStore.getState().offerScreenshots;
      if (wanted === (stop !== null)) return;
      stop?.();
      stop = wanted ? onScreenshot(heard) : null;
    };
    const unlisten = useUiStore.subscribe(arrange);
    arrange();
    return () => {
      unlisten();
      stop?.();
    };
  },
  join: (send, may) => {
    let told = taken;
    return () => {
      if (taken === told) return;
      if (!may().includes('photos')) told = taken;
      else if (send({ t: 'changed', what: ['screenshots'] })) told = taken;
    };
  },
  hear: {
    ask: answering({
      glance: async ({ dismiss }, { may }) => {
        const items = await glanceNow(may.includes('notifications'));
        const gone = may.includes('edit') ? items.find((item) => item.id === dismiss) : undefined;
        if (gone) dismissGlance(gone);
        const shots = may.includes('photos') && useUiStore.getState().offerScreenshots ? await screenshot(dismiss, may.includes('edit')) : [];
        return [...shots, ...items.filter((item) => item !== gone).map(forDesk)];
      },
    }),
  },
};
