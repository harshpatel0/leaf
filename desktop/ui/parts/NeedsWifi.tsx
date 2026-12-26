import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useColors } from '@/hooks/useColors';

import { askFor, useCanDirect, useDirect, useNeed } from '../link/direct';
import { send } from '../link/link';
import { usePrefs } from '../link/prefs';

import { Button } from './Button';
import { Plate } from './Plate';
import { Faint, Title } from './Words';

/** In place of a page that Bluetooth is too slow for, until WiFi Direct is open or there's something better. */
export function NeedsWifi({ what }: { what: string }) {
  const colors = useColors();
  const [asked, setAsked] = useState(false);
  const { state, failed } = useDirect();
  const can = useCanDirect();
  const direct = usePrefs((prefs) => prefs.direct);
  /** So the page has something to say for the moment before it begins to open. */
  const [began, setBegan] = useState(false);
  if (state !== 'off' && !began) setBegan(true);
  const opening = can && direct && (state === 'opening' || state === 'on' || (!began && !failed));
  return (
    <View style={styles.middle}>
      <Plate style={styles.card}>
        {opening ? (
          <>
            <View style={styles.row}>
              <ActivityIndicator size="small" color={colors.accent} />
              <Title>{`Getting ${what.toLowerCase()} ready`}</Title>
            </View>
            <Faint>They’re too much for Bluetooth, so LeafDesk is opening WiFi Direct to your phone. It closes again when you leave this page.</Faint>
          </>
        ) : (
          <>
            <Title>{`${what} need more than Bluetooth`}</Title>
            <Faint>
              {asked
                ? 'LeafDesk moves over by itself once your phone is on the same WiFi as this computer. If you’ve switched WiFi off for LeafDesk, your phone asks you first.'
                : `Join the same WiFi as this computer on your phone, or plug it in.${can ? ' Or open WiFi Direct, which needs neither.' : ''}`}
            </Faint>
            <View style={styles.row}>
              {can ? <Button label="Open WiFi Direct" main onPress={() => askFor('page')} /> : null}
              {asked ? null : <Button label="Try WiFi now" main={!can} onPress={() => void send({ t: 'wifi' }).then(setAsked)} />}
            </View>
          </>
        )}
      </Plate>
    </View>
  );
}

/** Keeps WiFi Direct open while a page that needs it is. */
export function KeepFast() {
  useNeed('page', true);
  return null;
}

const styles = StyleSheet.create({
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { maxWidth: 440, padding: 24, gap: 14, alignItems: 'flex-start' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
});
