import type { WindowFeature } from '../link/feature';

import { cards } from './cards';
import { clipboard } from './clipboard';
import { files } from './files';
import { look } from './look';
import { notifications } from './notifications';
import { photos } from './photos';
import { status } from './status';
import { transfers } from './transfers';

export const FEATURES: WindowFeature[] = [look, status, clipboard, notifications, cards, photos, files, transfers];
