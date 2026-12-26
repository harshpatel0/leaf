import { useUiStore } from '@/data/uiStore';
import { answering, type DeskFeature } from '@/desk/feature';
import type { DeskGlance } from '@/desk/format';
import { newScreenshot } from '@/native/desk';
import { dismissGlance } from '@/glance/dismissed';

import { forDesk, glanceNow } from './readGlance';

/** How long a screenshot is worth offering. */
const FRESH_MS = 10 * 60_000;
/** The last one you said no to. */
let refused: string | null = null;

/** A screenshot you've just taken, for a computer that may have photos. */
async function screenshot(dismiss: string | undefined, mayEdit: boolean): Promise<DeskGlance[]> {
  const shot = await newScreenshot(Date.now() - FRESH_MS).catch(() => null);
  if (!shot) return [];
  const id = `desk:shot:${shot.id}`;
  if (mayEdit && dismiss === id) refused = id;
  return refused === id ? [] : [{ id, source: 'desk', title: 'New screenshot', text: 'Ready to copy', card: null, photo: shot.id }];
}

/** At a Glance. Read when a computer asks and never by itself: nobody may be looking. */
export const glance: DeskFeature = {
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
