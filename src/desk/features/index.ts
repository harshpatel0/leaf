import type { DeskFeature } from '@/desk/feature';

import { cards, cardEdits } from './cards';
import { cardSources } from './cardSources';
import { clipboard } from './clipboard';
import { look } from './look';
import { notifications } from './notifications';
import { phoneStatus } from './phoneStatus';

/** In the order a computer that has just connected hears from them. `look` says hello, so it's first; cards come after where they're from. */
export const FEATURES: DeskFeature[] = [look, phoneStatus, clipboard, notifications, cardSources, cards, cardEdits];
