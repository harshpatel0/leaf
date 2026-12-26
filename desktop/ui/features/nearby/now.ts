import { useEffect, useState } from 'react';

import { host, type NearbyNow, type Phone } from '../../link/host';
import { useLink } from '../../link/link';

const OFTEN = 2000;

/** What the phone last said is in the way at its end. */
const THERE: Record<NonNullable<Phone['nearby']>, string> = {
  switch: 'Bluetooth is off in Leaf. Turn it on in Leaf’s settings, under LeafDesk.',
  permission: 'Android hasn’t allowed Leaf to use Bluetooth. In Leaf’s settings, open LeafDesk and tap Allow beside Nearby devices.',
  off: 'Your phone’s Bluetooth is off.',
  failed: 'Bluetooth didn’t start on your phone. In Leaf’s settings, under LeafDesk, turn it off and on again.',
};

/** `busy`: something's under way. */
export interface Now {
  words: string;
  busy: boolean;
}

function inWords({ state, why }: NearbyNow, phone: Phone | undefined): string {
  if (!phone) return 'Pair your phone first, over WiFi or by cable.';
  if (phone.way === 'bluetooth') return 'Connected over Bluetooth.';
  switch (state) {
    case 'off':
      return 'Bluetooth is off in LeafDesk settings.';
    case 'missing':
      return 'This computer has no Bluetooth, or its driver isn’t installed.';
    case 'asleep':
      return 'Bluetooth is off on this computer.';
    case 'broken':
      return `Bluetooth isn’t working on this computer. It said: ${why}`;
    case 'reaching':
      return 'Found your phone. This can take up to a minute.';
  }
  // It was heard, so what it said before doesn't matter any more.
  if (state === 'listening' && why) return `Found your phone, but couldn’t connect over Bluetooth. LeafDesk keeps trying. What went wrong: ${why}`;
  if (phone.nearby) return THERE[phone.nearby];
  if (phone.connected) return 'Ready for when there’s no WiFi or cable.';
  return 'Listening for your phone over Bluetooth. Not heard yet? In Leaf’s settings, under LeafDesk, check that Bluetooth is on and Nearby devices is allowed.';
}

/** How Bluetooth is going, kept up to date while it's shown. Null until that's known. */
export function useNearbyNow(): Now | null {
  const shown = useLink((state) => state.phone);
  const [now, setNow] = useState<Now | null>(null);
  useEffect(() => {
    let next: ReturnType<typeof setTimeout>;
    let on = true;
    const again = async () => {
      // Asked together: a phone says what's in its way without that being an event.
      const words = await Promise.all([host.call('nearby_state'), host.call('phones')]).then(
        ([state, phones]) => ({ words: inWords(state, phones.find(({ id }) => id === shown)), busy: state.state === 'reaching' }),
        () => null,
      );
      if (!on) return;
      setNow(words);
      next = setTimeout(() => void again(), OFTEN);
    };
    void again();
    return () => {
      on = false;
      clearTimeout(next);
    };
  }, [shown]);
  return now;
}
