import { setDeskScreen } from '@/desk/activity';
import type { DeskFeature } from '@/desk/feature';

/** Whether a computer has the phone's screen open. That goes through Android's debugging, so Leaf only knows from being told. */
export const screen: DeskFeature = {
  hear: {
    screen: ({ view }, { id }) => setDeskScreen(id, view === 'phone' || view === 'desktop' || view === 'app' ? view : null),
  },
};
