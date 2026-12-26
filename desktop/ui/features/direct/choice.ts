import { Bluetooth, Wifi } from 'lucide-react-native';

import { canDirect, need, useDirect } from '../../link/direct';
import { host } from '../../link/host';
import { useLink, way } from '../../link/link';
import type { MenuItem } from '../../parts/Menu';

/** For the phone's menu: WiFi Direct in place of Bluetooth until you go back, LeafDesk closes or the phone goes. */
export function directChoice(): MenuItem[] {
  const { phone } = useLink.getState();
  const now = way();
  if (!phone || !canDirect()) return [];
  if (now === 'direct') {
    return [
      {
        label: 'Go back to Bluetooth',
        Icon: Bluetooth,
        onPress: () => void host.call('close_direct', { phone }),
      },
    ];
  }
  if (now !== 'bluetooth') return [];
  return [
    {
      label: 'Use WiFi Direct for now',
      Icon: Wifi,
      onPress: () => {
        useDirect.setState({ kept: true });
        need('session');
      },
    },
  ];
}
