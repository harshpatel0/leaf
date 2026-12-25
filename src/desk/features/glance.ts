import { answering, type DeskFeature } from '@/desk/feature';
import { dismissGlance } from '@/glance/dismissed';

import { forDesk, glanceNow } from './readGlance';

/** At a Glance. Read when a computer asks and never by itself: nobody may be looking. */
export const glance: DeskFeature = {
  hear: {
    ask: answering({
      glance: async ({ dismiss }, { may }) => {
        const items = await glanceNow(may.includes('notifications'));
        const gone = may.includes('edit') ? items.find((item) => item.id === dismiss) : undefined;
        if (gone) dismissGlance(gone);
        return items.filter((item) => item !== gone).map(forDesk);
      },
    }),
  },
};
