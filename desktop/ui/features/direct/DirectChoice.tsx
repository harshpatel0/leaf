import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { Row } from '@/ui/Row';

import { useDirect } from '../../link/direct';
import { useLink } from '../../link/link';
import { usePrefs } from '../../link/prefs';
import { Faint, Title } from '../../parts/Words';

import { lookAtDirect } from '.';

/** In LeafDesk's settings. */
export function DirectChoice() {
  const { direct, directAlways } = usePrefs();
  const unable = useDirect((state) => state.unable);
  const phone = useLink(({ phones, phone: shown }) => phones.find((p) => p.id === shown));
  useEffect(lookAtDirect, []);
  return (
    <View style={styles.all}>
      <Title>WiFi Direct</Title>
      <Faint>{unable ? `${unable}.` : 'Your phone joins this computer directly, for what’s too much for Bluetooth. No WiFi network needed, and both keep the one they’re on.'}</Faint>
      {unable ? null : (
        <>
          <Row
            variant="toggle"
            label="Use WiFi Direct with Bluetooth"
            description="For photos, copying files and your phone’s screen. It opens when you need it and closes when you’re done"
            value={direct}
            onValueChange={(on) => usePrefs.setState({ direct: on })}
          />
          {direct ? (
            <Row
              variant="toggle"
              label="Replace Bluetooth with WiFi Direct"
              description="Stays open the whole time there’s no WiFi or cable. It uses a lot more of your phone’s battery"
              value={directAlways}
              onValueChange={(on) => usePrefs.setState({ directAlways: on })}
            />
          ) : null}
          {phone?.connected && !phone.direct ? <Faint>Your phone can’t do this yet. It needs Android 10 or later, the latest Leaf, and WiFi Direct switched on in Leaf’s settings under LeafDesk.</Faint> : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ all: { gap: 10 } });
