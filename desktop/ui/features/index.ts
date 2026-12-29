import type { WindowFeature } from '../link/feature';

import { apps } from './apps';
import { assistant } from './assistant';
import { cable } from './cable';
import { cards, packedPins, pins } from './cards';
import { clipboard } from './clipboard';
import { direct } from './direct';
import { files } from './files';
import { glance } from './glance';
import { guard } from './guard';
import { look } from './look';
import { media } from './media';
import { nearby } from './nearby';
import { notifications } from './notifications';
import { phoneCalls } from './phoneCalls';
import { photos } from './photos';
import { ready } from './ready';
import { screen } from './screen';
import { serviceKeys } from './serviceKeys';
import { shown } from './shown';
import { status } from './status';
import { transfers } from './transfers';
import { trayChoice } from './tray';
import { updates } from './updates';

export const FEATURES: WindowFeature[] = [shown, look, status, pins, glance, clipboard, serviceKeys, phoneCalls, ready, notifications, cards, apps, photos, files, screen, cable, nearby, direct, media, assistant, transfers, trayChoice, guard, updates];

/** Those in the window that comes up from the tray, which shows their panels in this order. */
export const IN_TRAY: WindowFeature[] = [shown, look, status, direct, packedPins, ready, glance, clipboard, notifications, serviceKeys, phoneCalls, media, cards, guard];

/** Those in the window with only your phone's apps. */
export const IN_APPS: WindowFeature[] = [shown, look, direct, apps, screen, guard];
