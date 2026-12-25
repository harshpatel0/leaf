import { StyleSheet, View } from 'react-native';

import { Row } from '@/ui/Row';

import { usePrefs } from '../../link/prefs';
import { Faint, Title } from '../../parts/Words';

import { switchCable } from '.';

/** In LeafDesk's settings. */
export function CableChoice() {
  const cable = usePrefs((state) => state.cable);
  return (
    <View style={styles.all}>
      <Title>Cable</Title>
      <Faint>For when there’s no WiFi. Everything works, photos and files too.</Faint>
      <Row
        variant="toggle"
        label="Connect by cable"
        description="Turn on USB debugging on your phone, and Cable in Leaf’s settings under LeafDesk. Your phone asks whether to allow this computer"
        value={cable}
        onValueChange={(on) => void switchCable(on)}
      />
    </View>
  );
}

const styles = StyleSheet.create({ all: { gap: 10 } });
