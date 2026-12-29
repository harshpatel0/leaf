import type { WindowFeature } from '../../link/feature';

import { TrayChoice } from './TrayChoice';

/** Which tray window you have, in LeafDesk's settings. */
export const trayChoice: WindowFeature = { name: 'trayChoice', Settings: TrayChoice };
