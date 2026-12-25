import type { WindowFeature } from '../link/feature';

import { cards } from './cards';
import { clipboard } from './clipboard';
import { look } from './look';
import { notifications } from './notifications';
import { status } from './status';

export const FEATURES: WindowFeature[] = [look, status, clipboard, notifications, cards];
