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
            ? 'LeafDesk moves over by itself once your phone is on the same WiFi as this computer. If you’ve switched WiFi off for LeafDesk, your phone asks you first.'
            : 'You’re connected over Bluetooth, which is fine for cards and notifications but too slow for these. Join the same WiFi as this computer on your phone, or plug it in.'}
        </Faint>
        {asked ? null : <Button label="Try WiFi now" main onPress={() => void send({ t: 'wifi' }).then(setAsked)} />}
      </Plate>
    </View>
  );
}

const styles = StyleSheet.create({
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { maxWidth: 440, padding: 24, gap: 14, alignItems: 'flex-start' },
});
