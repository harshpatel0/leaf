import type { WindowFeature } from '../link/feature';

import { assistant } from './assistant';
import { cards } from './cards';
import { clipboard } from './clipboard';
import { files } from './files';
import { guard } from './guard';
import { look } from './look';
import { notifications } from './notifications';
import { phoneCalls } from './phoneCalls';
import { photos } from './photos';
import { ready } from './ready';
import { serviceKeys } from './serviceKeys';
import { status } from './status';
import { transfers } from './transfers';

export const FEATURES: WindowFeature[] = [look, status, clipboard, serviceKeys, phoneCalls, ready, notifications, cards, photos, files, assistant, transfers, guard];
