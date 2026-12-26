import type { DeskFeature } from '@/desk/feature';

import { apps } from './apps';
import { assistant } from './assistant';
import { cards, cardEdits } from './cards';
import { cardSources } from './cardSources';
import { clipboard } from './clipboard';
import { glance } from './glance';
import { look } from './look';
import { media } from './media';
import { notifications } from './notifications';
import { phoneCalls } from './phoneCalls';
import { phoneStatus } from './phoneStatus';
import { phoneSettings } from './phoneSettings';
import { screen } from './screen';
import { serviceKeys } from './serviceKeys';

/** In the order a computer that has just connected hears from them. `look` says hello, so it's first; cards come after their keys and where they're from. */
export const FEATURES: DeskFeature[] = [look, phoneStatus, clipboard, notifications, serviceKeys, phoneCalls, cardSources, cards, cardEdits, assistant, glance, apps, phoneSettings, screen, media];
