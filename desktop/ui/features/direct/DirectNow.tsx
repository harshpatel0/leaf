import { Check } from 'lucide-react-native';
import { useEffect, useState } from 'react';

import { useDirect } from '../../link/direct';
import { host, type DirectState } from '../../link/host';
import { useLink } from '../../link/link';
import { usePrefs } from '../../link/prefs';
import { Button } from '../../parts/Button';
import { Toast } from '../../parts/Toast';

const SAID_MS = 3500;

const WORDS: Record<Exclude<DirectState, 'off'>, { title: string; about: string }> = {
  opening: { title: 'Opening WiFi Direct…', about: 'It can take your phone up to a minute' },
  on: { title: 'WiFi Direct is on', about: 'It closes by itself when you’re done' },
  closing: { title: 'Closing WiFi Direct…', about: 'To save your phone’s battery. Bluetooth takes over' },
};

/** Says so as it opens and as it closes. */
export function DirectNow() {
  const state = useDirect((direct) => direct.state);
  return state === 'off' ? null : <Now key={state} state={state} />;
}

function Now({ state }: { state: Exclude<DirectState, 'off'> }) {
  const phone = useLink((link) => link.phone);
  const kept = useDirect((direct) => direct.kept);
  const always = usePrefs((prefs) => prefs.directAlways);
  const [said, setSaid] = useState(false);
  useEffect(() => {
    if (state !== 'on') return;
    const done = setTimeout(() => setSaid(true), SAID_MS);
    return () => clearTimeout(done);
  }, [state]);
  if (said) return null;
  const { title, about } = WORDS[state];
  return (
    <Toast
      busy={state !== 'on'}
      Icon={Check}
      about={state === 'on' && (kept || always) ? 'In place of Bluetooth, until you go back' : about}
      action={state === 'opening' && phone ? <Button small label="Cancel" onPress={() => void host.call('close_direct', { phone })} /> : null}
    >
      {title}
    </Toast>
  );
}
