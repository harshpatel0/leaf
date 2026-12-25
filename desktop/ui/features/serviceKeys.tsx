import { useConnectionsStore } from '@/data/connectionsStore';
import { useRootStore } from '@/data/rootStore';

import type { WindowFeature } from '../link/feature';
import { useLink } from '../link/link';
import { Panel } from '../parts/Panel';
import { Faint } from '../parts/Words';

const forget = () => useConnectionsStore.setState({ keys: {} });

/** Cards that ask a service that wants a key of yours. */
const NEED = ['popcorn', 'youtube', 'traffic', 'gps', 'websearch'];

/** Those cards would otherwise only say they have no key, and nothing about why. */
function Hint() {
  const may = useLink((link) => link.may);
  const some = useRootStore((state) => state.cards.some((card) => NEED.includes(card.type)));
  if (!some || may.includes('keys') || may.length === 0) return null;
  return (
    <Panel title="Some cards need your keys">
      <Faint>Cards like Popcorn and Traffic use the keys you added to Leaf. To use them here, turn on Keys for services for this computer: on your phone, in Leaf’s settings under LeafDesk.</Faint>
    </Panel>
  );
}

/** Stand-ins for the phone's keys, which let Leaf's cards know they have one. The keys themselves stay on the Rust side (service_keys.rs). */
export const serviceKeys: WindowFeature = {
  name: 'serviceKeys',
  hear: { keys: ({ keys }) => useConnectionsStore.setState({ keys }) },
  allowed: (may) => {
    if (!may.includes('keys')) forget();
  },
  clear: forget,
  keep: () => useConnectionsStore.getState().keys,
  restore: (kept) => useConnectionsStore.setState({ keys: kept as ReturnType<typeof useConnectionsStore.getState>['keys'] }),
  home: { place: 'middle', Panel: Hint },
};
