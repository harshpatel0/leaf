import { create } from 'zustand';

import type { DeskPhoneStatus } from '@/desk/format';

import type { WindowFeature } from '../link/feature';
import { TitleText } from '../parts/TitleText';

const useStatus = create<{ status: DeskPhoneStatus | null }>()(() => ({ status: null }));

const NETWORK = { wifi: 'WiFi', mobile: 'Mobile data', other: 'Online', none: 'No internet' } as const;

const describe = (status: DeskPhoneStatus): string[] => [
  ...(status.battery === null ? [] : [`${status.battery}%${status.charging ? ', charging' : ''}`]),
  NETWORK[status.network],
  ...(status.doNotDisturb ? ['Do Not Disturb'] : status.ringer === 'on' ? [] : [status.ringer === 'vibrate' ? 'Vibrate' : 'Silent']),
  `${Math.round(status.freeGb)} GB free`,
];

function Status() {
  const { status } = useStatus();
  return status ? <TitleText>{describe(status).join(' · ')}</TitleText> : null;
}

/** Battery, network and so on. */
export const status: WindowFeature = {
  name: 'status',
  hear: { phone: (message) => useStatus.setState({ status: message.status }) },
  gone: () => useStatus.setState({ status: null }),
  Status,
};
