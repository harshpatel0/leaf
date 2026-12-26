import { Faint } from '../../parts/Words';

import { useNearbyNow } from './now';

/** One line on how Bluetooth is going, and what to do about it. */
export function NearbyStatus() {
  const now = useNearbyNow();
  return now ? <Faint>{now.words}</Faint> : null;
}
