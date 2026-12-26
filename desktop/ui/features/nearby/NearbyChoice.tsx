import { StyleSheet, View } from 'react-native';

import { Row } from '@/ui/Row';

import { host } from '../../link/host';
import { tell } from '../../link/link';
import { usePrefs } from '../../link/prefs';
import { Button } from '../../parts/Button';
import { Faint, Title } from '../../parts/Words';

import { switchNearby } from '.';
import { NearbyStatus } from './NearbyStatus';

/** In LeafDesk's settings. */
export function NearbyChoice() {
  const on = usePrefs((state) => state.nearby);
  return (
    <View style={styles.all}>
      <Title>Bluetooth</Title>
      <Faint>For cards, notifications and other small things when there’s no WiFi or cable. There’s nothing to pair in this computer’s own Bluetooth settings.</Faint>
      <Row variant="toggle" label="Connect over Bluetooth" description="By itself, about a minute after the WiFi goes" value={on} onValueChange={switchNearby} />
      {on ? <NearbyStatus /> : null}
      <View style={styles.row}>
        <Button label="Copy connection details" onPress={() => void host.call('copy_diary').then(() => tell('Copied. There’s nothing private in it.'), (e: unknown) => tell(`${String(e)}.`))} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ all: { gap: 10 }, row: { flexDirection: 'row' } });
