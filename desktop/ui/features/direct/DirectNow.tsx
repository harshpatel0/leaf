import { Check } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { Surface } from '@/ui/Surface';

import { useDirect } from '../../link/direct';
import { host, type DirectState } from '../../link/host';
import { useLink } from '../../link/link';
import { usePrefs } from '../../link/prefs';
import { Button } from '../../parts/Button';
import { Moving } from '../../parts/Moving';
import { Body, Faint } from '../../parts/Words';

const SAID_MS = 3500;

const WORDS: Record<Exclude<DirectState, 'off'>, { title: string; about: string }> = {
  opening: { title: 'Opening WiFi Direct…', about: 'Your phone is looking for this computer. It can take up to a minute' },
  on: { title: 'WiFi Direct is on', about: 'It closes by itself when you’re done' },
  closing: { title: 'Closing WiFi Direct…', about: 'To save your phone’s battery. Bluetooth takes over' },
};

/** Says so as it opens and as it closes, over whatever page is open. */
export function DirectNow() {
  const state = useDirect((direct) => direct.state);
  return state === 'off' ? null : <Now key={state} state={state} />;
}

function Now({ state }: { state: Exclude<DirectState, 'off'> }) {
  const colors = useColors();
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
    <Moving way="rise" style={styles.at}>
      <Surface material="sheet" radius={24} style={styles.card} role="status">
        {state === 'on' ? <Check size={20} color={colors.accent} /> : <ActivityIndicator size="small" color={colors.accent} />}
        <View style={styles.words}>
          <Body>{title}</Body>
          <Faint>{state === 'on' && (kept || always) ? 'In place of Bluetooth, until you go back' : about}</Faint>
        </View>
        {state === 'opening' && phone ? <Button label="Cancel" onPress={() => void host.call('close_direct', { phone })} /> : null}
      </Surface>
    </Moving>
  );
}

const styles = StyleSheet.create({
  at: { position: 'absolute', bottom: 24, alignSelf: 'center', maxWidth: 480 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 12 },
  words: { flexShrink: 1 },
});
