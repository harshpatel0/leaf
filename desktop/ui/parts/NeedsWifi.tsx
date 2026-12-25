import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { send } from '../link/link';

import { Button } from './Button';
import { Plate } from './Plate';
import { Faint, Title } from './Words';

/** In place of a page that Bluetooth is too slow for. */
export function NeedsWifi({ what }: { what: string }) {
  const [asked, setAsked] = useState(false);
  return (
    <View style={styles.middle}>
      <Plate style={styles.card}>
        <Title>{`${what} need WiFi`}</Title>
        <Faint>
          {asked
            ? 'Answer on your phone. LeafDesk moves over to WiFi by itself once it’s on.'
            : 'You’re connected over Bluetooth, which is fine for cards and notifications but too slow for these. Your phone has to be on the same WiFi as this computer, or on a cable with Connect by cable on in LeafDesk’s settings.'}
        </Faint>
        {asked ? null : <Button label="Ask my phone for WiFi" main onPress={() => void send({ t: 'wifi' }).then(setAsked)} />}
      </Plate>
    </View>
  );
}

const styles = StyleSheet.create({
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { maxWidth: 440, padding: 24, gap: 14, alignItems: 'flex-start' },
});
